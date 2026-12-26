import type { Metadata } from 'next';
import AppHeader from '@/shared/components/AppHeader';
import Footer from '@/shared/components/Footer';

export const metadata: Metadata = { title: 'Features – Kidraw' };

const GROUPS = [
    {
        title: 'Notebooks',
        items: [
            'Type and write by hand on the same page',
            'Pen with pressure, highlighter, and an eraser that removes whole strokes',
            'Loop around handwriting to move, copy, recolor or delete it',
            'Lined, grid, dotted or blank paper',
            'Import PDFs and images as pages, and write on them',
            'Search everything you typed, across all notebooks',
            'Print a notebook or save it as a PDF',
        ],
    },
    {
        title: 'Boards',
        items: [
            'Endless canvas with shapes, connected arrows, sticky notes, text and images',
            'Share by email or link, to view or to edit',
            'See other people’s cursors and changes live',
            'Comments, frames and a presentation mode',
            'Saved versions you can go back to',
            'Export as image, PDF, Mermaid or React code',
        ],
    },
];

export default function FeaturesPage() {
    return (
        <div className="flex min-h-dvh flex-col">
            <AppHeader />
            <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
                <h1 className="text-3xl font-bold tracking-tight">What you can do in Kidraw</h1>
                <div className="mt-10 grid gap-10 md:grid-cols-2">
                    {GROUPS.map(({ title, items }) => (
                        <section key={title}>
                            <h2 className="text-lg font-semibold">{title}</h2>
                            <ul className="mt-3 list-disc space-y-2 pl-5 text-muted-foreground marker:text-primary">{items.map((item) => <li key={item}>{item}</li>)}</ul>
                        </section>
                    ))}
                </div>
            </main>
            <Footer />
        </div>
    );
}
