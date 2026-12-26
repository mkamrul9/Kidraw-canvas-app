import StarterKit from '@tiptap/starter-kit';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import Highlight from '@tiptap/extension-highlight';
import { generateHTML, type JSONContent } from '@tiptap/react';

const schema = [
    // Adding a trailing paragraph on open would count as an edit and trigger a save.
    StarterKit.configure({ heading: { levels: [1, 2] }, trailingNode: false, link: { openOnClick: false }, undoRedo: { depth: 1000 } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Highlight,
];

export const noteExtensions = [...schema, Placeholder.configure({ placeholder: 'Start typing, or pick the pen to write by hand' })];

/** Read-only HTML for thumbnails and printing. The schema drops anything it does not know. */
export function documentHtml(content: JSONContent | null): string {
    if (!content?.content?.length) return '';
    try {
        return generateHTML(content, schema);
    } catch (error) {
        console.error('This page has text that cannot be shown', error);
        return '';
    }
}
