//! Typst (<https://typst.app>, Apache-2.0) for a browser worker.
//!
//! One `Engine` holds the fonts, the files and the last finished document. Preview, checks and PDF all read
//! that same document, so they cannot disagree about where anything is.

mod inspect;

use std::collections::BTreeMap;
use std::num::NonZeroUsize;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use typst::diag::{FileError, FileResult, SourceDiagnostic, SourceResult};
use typst::foundations::{Bytes, Datetime, Duration, Smart};
use typst::layout::PageRanges;
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_layout::PagedDocument;
use typst_pdf::{PdfOptions, PdfStandard, PdfStandards, Timestamp};
use wasm_bindgen::prelude::*;

const MAIN: &str = "/main.typ";

fn file_id(path: &str) -> Result<FileId, String> {
    let path = VirtualPath::new(path).map_err(|_| format!("invalid path {path}"))?;
    Ok(RootedPath::new(VirtualRoot::Project, path).intern())
}

fn library() -> &'static LazyHash<Library> {
    static LIBRARY: OnceLock<LazyHash<Library>> = OnceLock::new();
    LIBRARY.get_or_init(|| LazyHash::new(Library::default()))
}

/// Everything Typst may read. It has no way to reach a network, a clock or packages.
struct Files {
    main: FileId,
    files: BTreeMap<FileIdKey, Bytes>,
    sources: BTreeMap<FileIdKey, Source>,
    /// By the name the caller gave them, so the order, and with it the output, does not depend on loading order.
    fonts: BTreeMap<String, Vec<Font>>,
    list: Vec<Font>,
    book: LazyHash<FontBook>,
}

type FileIdKey = String;

fn key(id: FileId) -> FileIdKey {
    id.get().vpath().get_with_slash().to_string()
}

impl World for Files {
    fn library(&self) -> &LazyHash<Library> {
        library()
    }
    fn book(&self) -> &LazyHash<FontBook> {
        &self.book
    }
    fn main(&self) -> FileId {
        self.main
    }
    fn source(&self, id: FileId) -> FileResult<Source> {
        self.sources.get(&key(id)).cloned().ok_or(FileError::AccessDenied)
    }
    fn file(&self, id: FileId) -> FileResult<Bytes> {
        self.files.get(&key(id)).cloned().ok_or(FileError::AccessDenied)
    }
    fn font(&self, index: usize) -> Option<Font> {
        self.list.get(index).cloned()
    }
    fn today(&self, _: Option<Duration>) -> Option<Datetime> {
        None
    }
}

#[derive(Serialize)]
struct Problem {
    message: String,
    hints: Vec<String>,
}

fn problems<'a>(list: impl IntoIterator<Item = &'a SourceDiagnostic>) -> Vec<Problem> {
    list.into_iter()
        .map(|d| Problem {
            message: d.message.to_string(),
            hints: d.hints.iter().map(|h| h.v.to_string()).collect(),
        })
        .collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Compiled {
    pages: usize,
    errors: Vec<Problem>,
    warnings: Vec<Problem>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Export {
    /// Names as in Typst: `a-2b`, `ua-1`, `1.7`.
    standards: Vec<PdfStandard>,
    /// Physical pages, counted from 1, each range inclusive. Empty for all.
    pages: Vec<(usize, usize)>,
    ident: String,
    creator: String,
    /// UTC: year, month, day, hour, minute, second.
    timestamp: Option<(i32, u8, u8, u8, u8, u8)>,
}

#[wasm_bindgen]
pub struct Engine {
    world: Files,
    document: Option<PagedDocument>,
}

#[wasm_bindgen]
impl Engine {
    #[wasm_bindgen(constructor)]
    #[allow(clippy::new_without_default)]
    pub fn new() -> Engine {
        Engine {
            world: Files {
                main: file_id(MAIN).unwrap(),
                files: BTreeMap::new(),
                sources: BTreeMap::new(),
                fonts: BTreeMap::new(),
                list: Vec::new(),
                book: LazyHash::new(FontBook::new()),
            },
            document: None,
        }
    }

    /// Adds or replaces a font file (TTF, OTF, TTC). Returns how many fonts it holds; 0 if it cannot be read.
    #[wasm_bindgen(js_name = putFont)]
    pub fn put_font(&mut self, name: &str, data: Vec<u8>) -> usize {
        let fonts: Vec<Font> = Font::iter(Bytes::new(data)).collect();
        let count = fonts.len();
        if count > 0 {
            self.world.fonts.insert(name.into(), fonts);
            self.rebuild_book();
        }
        count
    }

    #[wasm_bindgen(js_name = dropFont)]
    pub fn drop_font(&mut self, name: &str) {
        if self.world.fonts.remove(name).is_some() {
            self.rebuild_book();
        }
    }

    fn rebuild_book(&mut self) {
        self.world.list = self.world.fonts.values().flatten().cloned().collect();
        self.world.book = LazyHash::new(FontBook::from_fonts(&self.world.list));
    }

    /// Adds or replaces a file the template reads. Files ending in `.typ` are source code.
    #[wasm_bindgen(js_name = putFile)]
    pub fn put_file(&mut self, path: &str, data: Vec<u8>) -> Result<(), JsError> {
        let id = file_id(path).map_err(|e| JsError::new(&e))?;
        if path.ends_with(".typ") {
            let text = String::from_utf8(data).map_err(|_| JsError::new("source is not UTF-8"))?;
            self.world.sources.insert(key(id), Source::new(id, text));
        } else {
            self.world.files.insert(key(id), Bytes::new(data));
        }
        Ok(())
    }

    #[wasm_bindgen(js_name = dropFile)]
    pub fn drop_file(&mut self, path: &str) {
        self.world.files.remove(path);
        self.world.sources.remove(path);
    }

    /// Typesets. On failure the previous document stays available.
    pub fn compile(&mut self) -> String {
        let result = typst::compile::<PagedDocument>(&self.world);
        let warnings = problems(&result.warnings);
        let compiled = match result.output {
            Ok(document) => {
                let pages = document.pages().len();
                self.document = Some(document);
                Compiled { pages, errors: vec![], warnings }
            }
            Err(errors) => Compiled { pages: 0, errors: problems(&errors), warnings },
        };
        typst::comemo::evict(8);
        serde_json::to_string(&compiled).unwrap()
    }

    /// Where every labelled part of the article ended up, which fonts and images were set, and what is missing.
    pub fn inspect(&self) -> String {
        match &self.document {
            Some(document) => serde_json::to_string(&inspect::inspect(document)).unwrap(),
            None => "null".into(),
        }
    }

    /// Text of a page with its position, in the order it was set.
    #[wasm_bindgen(js_name = pageText)]
    pub fn page_text(&self, page: usize) -> String {
        let text = self.document.as_ref().and_then(|d| d.pages().get(page)).map(inspect::text);
        serde_json::to_string(&text).unwrap()
    }

    #[wasm_bindgen(js_name = pageSvg)]
    pub fn page_svg(&self, page: usize) -> Option<String> {
        let page = self.document.as_ref()?.pages().get(page)?;
        Some(typst_svg::svg(page, &Default::default()))
    }

    /// The last document as PDF. Fails if a requested standard cannot be met.
    pub fn pdf(&self, options: &str) -> Result<Vec<u8>, JsError> {
        self.export(options).map_err(|e| JsError::new(&e))
    }
}

impl Engine {
    pub fn export(&self, options: &str) -> Result<Vec<u8>, String> {
        let document = self.document.as_ref().ok_or("nothing typeset")?;
        let options: Export = serde_json::from_str(options).map_err(|e| e.to_string())?;
        let standards = if options.standards.is_empty() {
            PdfStandards::default()
        } else {
            PdfStandards::new(&options.standards).map_err(|e| e.message().to_string())?
        };
        let ranges = options
            .pages
            .iter()
            .map(|&(from, to)| NonZeroUsize::new(from)..=NonZeroUsize::new(to))
            .collect::<Vec<_>>();
        // The engine cannot tag a part of a document.
        let tagged = ranges.is_empty();
        let timestamp = options
            .timestamp
            .and_then(|(y, mo, d, h, mi, s)| Datetime::from_ymd_hms(y, mo, d, h, mi, s))
            .map(Timestamp::new_utc);
        let result: SourceResult<Vec<u8>> = typst_pdf::pdf(
            document,
            &PdfOptions {
                ident: Smart::Custom(options.ident),
                creator: Smart::Custom(Some(options.creator.into())),
                timestamp,
                page_ranges: (!ranges.is_empty()).then(|| PageRanges::new(ranges)),
                standards,
                tagged,
                pretty: false,
            },
        );
        result.map_err(|errors| {
            problems(&errors).into_iter().map(|p| p.message).collect::<Vec<_>>().join("\n")
        })
    }
}

/// What a font file says about itself, one entry per font. `null` if it is not a font this engine can use.
#[wasm_bindgen(js_name = describeFonts)]
pub fn describe_fonts(data: &[u8]) -> String {
    serde_json::to_string(&inspect::fonts(data)).unwrap()
}
