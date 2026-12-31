/** TeX names for characters. Any Unicode character may also be written directly. */
export const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', cdot: '⋅', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '⋆', circ: '∘', bullet: '∙', oplus: '⊕', ominus: '⊖', otimes: '⊗', odot: '⊙', cap: '∩', cup: '∪', setminus: '∖', wedge: '∧', land: '∧', vee: '∨', lor: '∨',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', ll: '≪', gg: '≫', equiv: '≡', approx: '≈', sim: '∼', simeq: '≃', cong: '≅', propto: '∝', in: '∈', notin: '∉', ni: '∋', subset: '⊂', supset: '⊃', subseteq: '⊆', supseteq: '⊇', perp: '⊥', parallel: '∥', mid: '∣', vdash: '⊢', models: '⊨', prec: '≺', succ: '≻',
  to: '→', rightarrow: '→', leftarrow: '←', gets: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔', implies: '⇒', mapsto: '↦', uparrow: '↑', downarrow: '↓', longrightarrow: '⟶',
  sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂', bigoplus: '⨁', bigotimes: '⨂', bigvee: '⋁', bigwedge: '⋀',
  infty: '∞', partial: '∂', nabla: '∇', forall: '∀', exists: '∃', nexists: '∄', neg: '¬', lnot: '¬', emptyset: '∅', varnothing: '∅', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', angle: '∠', degree: '°', prime: '′', dagger: '†', ddagger: '‡', top: '⊤', bot: '⊥',
  ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱', colon: ':', backslash: '\\',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', lbrace: '{', rbrace: '}', lvert: '|', rvert: '|', vert: '|', lVert: '‖', rVert: '‖', Vert: '‖', lbrack: '[', rbrack: ']',
};

export const FUNCTIONS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'exp', 'log', 'ln', 'lg', 'det', 'dim', 'ker', 'gcd', 'deg', 'arg', 'hom', 'Pr', 'lim', 'limsup', 'liminf', 'max', 'min', 'sup', 'inf']);
/** Scripts of these stand above and below in a displayed formula. */
export const LIMIT_FUNCTIONS = new Set(['lim', 'limsup', 'liminf', 'max', 'min', 'sup', 'inf', 'det', 'gcd', 'Pr']);

export const LARGE_OPERATORS = new Set('∑∏∐∫∬∭∮⋃⋂⨁⨂⋁⋀');
export const INTEGRALS = new Set('∫∬∭∮');
export const RELATIONS = new Set('=<>≤≥≠≪≫≡≈∼≃≅∝∈∉∋⊂⊃⊆⊇⊥∥∣⊢⊨≺≻→←↔⇒⇐⇔↦↑↓⟶:≔');
export const BINARY = new Set('+-−×⋅÷±∓∗⋆∘∙⊕⊖⊗⊙∩∪∖∧∨*/');
export const PUNCTUATION = new Set(',;，；');

export const ACCENTS: Record<string, string> = { hat: '^', widehat: '^', bar: '¯', overline: '¯', vec: '→', overrightarrow: '→', tilde: '~', widetilde: '~', dot: '˙', ddot: '¨', underline: '_', check: 'ˇ', breve: '˘' };

export const VARIANTS = ['mathrm', 'mathbf', 'mathit', 'mathbb', 'mathcal', 'mathfrak', 'mathsf', 'mathtt', 'boldsymbol', 'text', 'operatorname'] as const;
export type Variant = (typeof VARIANTS)[number];
