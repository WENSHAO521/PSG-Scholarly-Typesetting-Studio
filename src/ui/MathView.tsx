import { createElement, type ReactNode } from 'react';
import type { MathElement } from '../math/mathml';

/** A formula drawn by the browser, for a quick look. The page itself is set by the engine. */
export const MathView = ({ element }: { element: MathElement }): ReactNode => draw(element, 0);

const draw = (node: MathElement | string, key: number): ReactNode => (typeof node === 'string' ? node : createElement(node.name, { key, ...node.attrs }, ...node.children.map(draw)));
