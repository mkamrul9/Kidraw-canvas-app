import type { Metadata } from 'next';
import AppHeader from '@/shared/components/AppHeader';
import Footer from '@/shared/components/Footer';
import { MAX_NOTEBOOKS, MAX_PAGES } from '@/features/notes/limits';
import { SHORTCUTS } from '@/features/canvas/constants/shortcuts';

export const metadata: Metadata = { title: 'Help – Kidraw' };

const QUESTIONS = [
    ['How do I write by hand?', 'Open a notebook and pick the pen at the bottom of the page. With a stylus, fingers scroll the page. Without one, your finger draws and two fingers scroll and zoom. The hand button in the pen options changes this.'],
    ['Can I write on a PDF?', 'Yes. In a notebook, open the menu at the top right and choose “Import PDF or image”. Every PDF page becomes a notebook page. “Print or save as PDF” in the same menu exports it with your notes.'],
    ['How is my work saved?', 'By itself, about a second after each change. If the connection drops, changes stay on your device and are saved once you are back online.'],
    ['How do I work on a board with others?', 'Press Share on the board. Invite people by email, or turn on the link and choose whether it lets people view or edit.'],
    ['Who can see my notebooks?', 'Only you. Notebooks cannot be shared yet.'],
    ['How much can I store?', `Up to ${MAX_NOTEBOOKS} notebooks with ${MAX_PAGES} pages each, and a set amount of space for everything in them. Settings shows how much you have used. When the space is full you can still read, shorten and delete, and new work waits on your device until there is room.`],
    ['I deleted something. Can I get it back?', 'Boards and notebooks stay in Trash on the home page until you delete them forever. Single notebook pages are deleted right away.'],
];

const NOTEBOOK_SHORTCUTS: [string, string][] = [
    ['Type', 'T'], ['Pen', 'P'], ['Highlighter', 'H'], ['Eraser', 'E'], ['Select ink', 'L'], ['Stop typing', 'Esc'], ['Undo', 'Ctrl Z'], ['Redo', 'Ctrl Y'], ['Next page', 'Page Down'], ['Previous page', 'Page Up'],
];

export default function HelpPage() {
    return (
        <div className="flex min-h-dvh flex-col">
            <AppHeader />
            <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
                <h1 className="text-3xl font-bold tracking-tight">Help</h1>
                <dl className="mt-8 space-y-6">
                    {QUESTIONS.map(([question, answer]) => (
                        <div key={question}>
                            <dt className="font-semibold">{question}</dt>
                            <dd className="mt-1 max-w-2xl text-muted-foreground">{answer}</dd>
                        </div>
                    ))}
                </dl>
                <h2 id="shortcuts" className="mt-14 text-xl font-semibold">Keyboard shortcuts</h2>
                <p className="mt-1 text-sm text-muted-foreground">On a Mac, use Cmd instead of Ctrl.</p>
                <div className="mt-6 grid gap-x-12 gap-y-8 sm:grid-cols-2">
                    <Shortcuts title="Notebooks" items={NOTEBOOK_SHORTCUTS} />
                    {SHORTCUTS.map(([title, items]) => <Shortcuts key={title} title={`Boards: ${title.toLowerCase()}`} items={items} />)}
                </div>
            </main>
            <Footer />
        </div>
    );
}

function Shortcuts({ title, items }: { title: string; items: [string, string][] }) {
    return (
        <section>
            <h3 className="mb-2 text-sm font-medium">{title}</h3>
            <dl className="text-sm">
                {items.map(([action, keys]) => (
                    <div key={action} className="flex justify-between gap-4 border-b py-1.5">
                        <dt className="text-muted-foreground">{action}</dt>
                        <dd><kbd className="font-sans">{keys}</kbd></dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
