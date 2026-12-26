import type { JSONContent } from '@tiptap/react';

export const PAPERS = ['lined', 'blank', 'grid', 'dotted'] as const;
export type Paper = (typeof PAPERS)[number];

export const COVERS = ['violet', 'blue', 'green', 'amber', 'rose', 'slate'] as const;
export type Cover = (typeof COVERS)[number];

/** A4 at 96 dpi. Ink and text are stored in these units whatever the zoom. */
export const PAGE_WIDTH = 794;
export const PAGE_HEIGHT = 1123;

export type InkTool = 'pen' | 'highlighter';

export type Stroke = {
    id: string;
    tool: InkTool;
    color: string;
    size: number;
    /** Flat list of x, y, pressure. */
    points: number[];
};

export type PageContent = { content: JSONContent | null; strokes: Stroke[]; paper: Paper };

export type PageSummary = { id: string; position: number; paper: Paper; revision: number; hasBackground: boolean; preview: string };

export type NotebookDetails = { id: string; title: string; cover: Cover; updatedAt: string; pages: PageSummary[] };
