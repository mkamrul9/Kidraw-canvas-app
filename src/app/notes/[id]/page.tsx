import type { Metadata } from 'next';
import NotebookEditor from '@/features/notes/components/NotebookEditor';
import { Opens } from '@/shared/components/Opens';

export const metadata: Metadata = { title: 'Notebook – Kidraw', robots: { index: false } };

export default async function NotebookPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <Opens id={id}><NotebookEditor id={id} /></Opens>;
}
