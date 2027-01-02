use std::collections::{BTreeMap, BTreeSet};
use std::hash::{Hash, Hasher};

use serde::Serialize;
use ttf_parser::{Face, PlatformId, name_id};
use typst::introspection::{Location, Tag};
use typst::layout::{Abs, Frame, FrameItem, Point, Size, Transform};

use typst::text::{FontInfo, FontStyle, TextItem};
use typst::visualize::ImageKind;
use typst_layout::{Page, PagedDocument};

/// Labels that start with this mark page furniture. Only the watermark is left out of the digest.
const WATERMARK: &str = "~watermark";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Inspection {
    pages: Vec<PageInfo>,
    regions: Vec<Region>,
    images: Vec<Placed>,
    /// Characters no available font has, with the part of the article they are in.
    missing: Vec<Missing>,
    fonts: Vec<UsedFont>,
    /// Text that leaves the sheet of paper.
    cut: Vec<Region>,
}

#[derive(Serialize)]
struct PageInfo {
    width: f64,
    height: f64,
    /// The printed page number.
    number: u64,
    /// Equal for pages on which the same text and images stand at the same places.
    digest: String,
    empty: bool,
}

#[derive(Serialize, Clone)]
struct Region {
    id: String,
    page: usize,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Placed {
    #[serde(flatten)]
    region: Region,
    pixel_width: f64,
    pixel_height: f64,
    /// Drawn from lines, so it has no resolution.
    vector: bool,
}

#[derive(Serialize, PartialEq, Eq, PartialOrd, Ord)]
struct Missing {
    id: String,
    text: String,
}

#[derive(Serialize, PartialEq, Eq, PartialOrd, Ord)]
struct UsedFont {
    family: String,
    name: String,
}

#[derive(Serialize)]
pub struct Text {
    text: String,
    x: f64,
    /// Baseline, from the top of the page.
    y: f64,
    width: f64,
    size: f64,
    font: String,
}

fn round(value: f64) -> f64 {
    (value * 1000.0).round() / 1000.0
}

/// Calls back for every item with its position on the page and the innermost label around it.
struct Walk<'a> {
    open: &'a mut Vec<(Location, String)>,
    visit: &'a mut dyn FnMut(&FrameItem, Transform, &str, Option<(Point, Point)>),
    /// What a surrounding frame lets through, as for a cropped picture.
    clip: Option<(Point, Point)>,
}

impl Walk<'_> {
    fn frame(&mut self, frame: &Frame, transform: Transform) {
        for (pos, item) in frame.items() {
            let here = transform.pre_concat(Transform::translate(pos.x, pos.y));
            match item {
                FrameItem::Tag(Tag::Start(content, _)) => {
                    if let (Some(label), Some(location)) = (content.label(), content.location()) {
                        self.open.push((location, label.resolve().as_str().to_string()));
                    }
                }
                FrameItem::Tag(Tag::End(location, ..)) => {
                    if let Some(at) = self.open.iter().rposition(|(l, _)| l == location) {
                        self.open.remove(at);
                    }
                }
                FrameItem::Group(group) => {
                    let inner = here.pre_concat(group.transform);
                    let outer = self.clip;
                    if group.clip.is_some() {
                        let own = corners(Point::zero(), group.frame.size(), inner);
                        self.clip = outer.map_or(own, |o| own.map(|a| overlap(a, o)));
                    }
                    self.frame(&group.frame, inner);
                    self.clip = outer;
                }
                _ => {
                    let label = self.open.last().map_or("", |(_, label)| label.as_str());
                    (self.visit)(item, here, label, self.clip);
                }
            }
        }
    }
}

/// The box an item takes, from its advance and size, not from its ink.
fn bounds(item: &FrameItem, transform: Transform) -> Option<(Point, Point)> {
    let (top_left, size) = match item {
        FrameItem::Text(text) => {
            (Point::new(Abs::zero(), text.size * -0.8), Size::new(text.width(), text.size))
        }
        FrameItem::Image(_, size, _) => (Point::zero(), *size),
        _ => return None,
    };
    corners(top_left, size, transform)
}

fn overlap(a: (Point, Point), b: (Point, Point)) -> (Point, Point) {
    let min = a.0.max(b.0);
    (min, a.1.min(b.1).max(min))
}

fn corners(top_left: Point, size: Size, transform: Transform) -> Option<(Point, Point)> {
    let corners = [
        top_left,
        top_left + Point::with_x(size.x),
        top_left + Point::with_y(size.y),
        top_left + size.to_point(),
    ]
    .map(|p| p.transform(transform));
    let min = corners.into_iter().reduce(|a, b| a.min(b))?;
    let max = corners.into_iter().reduce(|a, b| a.max(b))?;
    Some((min, max))
}

fn region(id: &str, page: usize, (min, max): (Point, Point)) -> Region {
    Region {
        id: id.into(),
        page,
        x: round(min.x.to_pt()),
        y: round(min.y.to_pt()),
        width: round((max.x - min.x).to_pt()),
        height: round((max.y - min.y).to_pt()),
    }
}

fn font_name(text: &TextItem) -> String {
    text.font.font().post_script_name().unwrap_or_else(|| text.font.font().info().family.clone())
}

pub fn inspect(document: &PagedDocument) -> Inspection {
    let mut open = Vec::new();
    let mut pages = Vec::new();
    let mut regions: Vec<Region> = Vec::new();
    // Index of the newest region of a label, which later items on the same page may extend.
    let mut newest: BTreeMap<String, usize> = BTreeMap::new();
    let mut images = Vec::new();
    let mut missing = BTreeSet::new();
    let mut fonts = BTreeSet::new();
    let mut cut = Vec::new();

    for (index, page) in document.pages().iter().enumerate() {
        let size = page.frame.size();
        let mut hasher = std::hash::DefaultHasher::new();
        let mut empty = true;
        let mut visit = |item: &FrameItem, transform: Transform, id: &str, clip: Option<(Point, Point)>| {
            let Some(whole) = bounds(item, transform) else { return };
            // Only pictures are cropped; a frame that cuts text off is a fault, which the checks must see.
            let area = match (item, clip) {
                (FrameItem::Image(..), Some(c)) => overlap(whole, c),
                _ => whole,
            };
            if id != WATERMARK {
                (round(whole.0.x.to_pt()).to_bits(), round(whole.0.y.to_pt()).to_bits()).hash(&mut hasher);
                (round(whole.1.x.to_pt()).to_bits(), round(whole.1.y.to_pt()).to_bits()).hash(&mut hasher);
            }
            match item {
                FrameItem::Text(text) => {
                    if id != WATERMARK {
                        text.text.hash(&mut hasher);
                        font_name(text).hash(&mut hasher);
                    }
                    fonts.insert(UsedFont {
                        family: text.font.font().info().family.clone(),
                        name: font_name(text),
                    });
                    for glyph in text.glyphs.iter().filter(|g| g.id == 0) {
                        let text = text.text.get(glyph.range()).unwrap_or_default().to_string();
                        missing.insert(Missing { id: id.into(), text });
                    }
                }
                FrameItem::Image(image, ..) => images.push(Placed {
                    // The size of the whole picture, which its pixels belong to.
                    region: region(id, index, whole),
                    pixel_width: image.width(),
                    pixel_height: image.height(),
                    vector: !matches!(image.kind(), ImageKind::Raster(_)),
                }),
                _ => {}
            }
            if id == WATERMARK {
                return;
            }
            if !id.starts_with('~') {
                empty = false;
            }
            let (min, max) = area;
            let slack = Abs::pt(0.5);
            if min.x < -slack || min.y < -slack || max.x > size.x + slack || max.y > size.y + slack {
                cut.push(region(id, index, area));
            }
            if id.is_empty() {
                return;
            }
            let new = region(id, index, area);
            let extend = newest.get(id).copied().filter(|&at| {
                let last = &regions[at];
                // A label that comes back much further down, as publication details do, is a place of its own.
                if new.y > last.y + last.height + 2.0 * new.height + 24.0 {
                    return false;
                }
                // Text that jumps back up has gone on in the next column.
                last.page == index && new.y > last.y + last.height - 2.5 * new.height.max(12.0)
                    || last.page == index && new.y >= last.y - 1.0 && new.x < last.x + last.width && new.x + new.width > last.x
            });
            match extend {
                Some(at) => {
                    let last = &mut regions[at];
                    let right = (last.x + last.width).max(new.x + new.width);
                    let bottom = (last.y + last.height).max(new.y + new.height);
                    last.x = last.x.min(new.x);
                    last.y = last.y.min(new.y);
                    last.width = round(right - last.x);
                    last.height = round(bottom - last.y);
                }
                None => {
                    newest.insert(id.into(), regions.len());
                    regions.push(new);
                }
            }
        };
        Walk { open: &mut open, visit: &mut visit, clip: None }.frame(&page.frame, Transform::identity());
        pages.push(PageInfo {
            width: round(size.x.to_pt()),
            height: round(size.y.to_pt()),
            number: page.number,
            digest: format!("{:016x}", hasher.finish()),
            empty,
        });
    }

    Inspection {
        pages,
        regions,
        images,
        missing: missing.into_iter().collect(),
        fonts: fonts.into_iter().collect(),
        cut,
    }
}

pub fn text(page: &Page) -> Vec<Text> {
    let mut result = Vec::new();
    let mut visit = |item: &FrameItem, transform: Transform, _: &str, _: Option<(Point, Point)>| {
        if let FrameItem::Text(text) = item {
            let at = Point::zero().transform(transform);
            result.push(Text {
                text: text.text.to_string(),
                x: round(at.x.to_pt()),
                y: round(at.y.to_pt()),
                width: round(text.width().to_pt()),
                size: round(text.size.to_pt()),
                font: font_name(text),
            });
        }
    };
    Walk { open: &mut Vec::new(), visit: &mut visit, clip: None }.frame(&page.frame, Transform::identity());
    result
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FontFace {
    family: String,
    full_name: String,
    style: &'static str,
    weight: u16,
    variable: bool,
    math: bool,
    /// OS/2 fsType: which kinds of embedding the font's owner allows. `null` if the font does not say.
    embedding: Option<u16>,
    copyright: String,
    license: String,
    /// Covered characters as ranges, both ends inclusive.
    coverage: Vec<(u32, u32)>,
}

fn name(face: &Face, id: u16) -> String {
    let names = || face.names().into_iter().filter(|n| n.name_id == id);
    names()
        .find(|n| n.platform_id == PlatformId::Windows && n.language_id == 0x0409)
        .and_then(|n| n.to_string())
        .or_else(|| names().find_map(|n| n.to_string()))
        .unwrap_or_default()
}

pub fn fonts(data: &[u8]) -> Option<Vec<FontFace>> {
    let count = ttf_parser::fonts_in_collection(data).unwrap_or(1).min(64);
    let faces: Vec<FontFace> = (0..count)
        .filter_map(|index| {
            let face = Face::parse(data, index).ok()?;
            let info = FontInfo::new(data, index)?;
            let mut coverage: Vec<(u32, u32)> = Vec::new();
            for point in info.coverage.iter() {
                match coverage.last_mut() {
                    Some(last) if last.1 + 1 == point => last.1 = point,
                    _ => coverage.push((point, point)),
                }
            }
            let embedding = face
                .raw_face()
                .table(ttf_parser::Tag::from_bytes(b"OS/2"))
                .and_then(|t| t.get(8..10))
                .map(|b| u16::from_be_bytes([b[0], b[1]]));
            Some(FontFace {
                family: info.family,
                full_name: name(&face, name_id::FULL_NAME),
                style: match info.variant.style {
                    FontStyle::Normal => "normal",
                    FontStyle::Italic => "italic",
                    FontStyle::Oblique => "oblique",
                },
                weight: info.variant.weight.to_number(),
                variable: face.is_variable(),
                math: face.tables().math.is_some(),
                embedding,
                copyright: name(&face, name_id::COPYRIGHT_NOTICE),
                license: name(&face, name_id::LICENSE),
                coverage,
            })
        })
        .collect();
    (!faces.is_empty()).then_some(faces)
}
