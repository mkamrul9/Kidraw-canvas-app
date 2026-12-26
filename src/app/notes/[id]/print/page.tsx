import type { Metadata } from 'next';
import PrintView from '@/features/notes/components/PrintView';

export const metadata: Metadata = { title: 'Print – Kidraw', robots: { index: false } };

export default async function PrintNotebookPage({ params }: { params: Promise<{ id: string }> }) {
    return <PrintView id={(await params).id} />;
}
