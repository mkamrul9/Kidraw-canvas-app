import type { Metadata } from 'next';
import NotebookEditor from '@/features/notes/components/NotebookEditor';

export const metadata: Metadata = { title: 'Notebook – Kidraw', robots: { index: false } };

export default async function NotebookPage({ params }: { params: Promise<{ id: string }> }) {
    return <NotebookEditor id={(await params).id} />;
}
