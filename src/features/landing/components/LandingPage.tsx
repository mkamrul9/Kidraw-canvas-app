import Link from 'next/link';
import { FileText, Highlighter, ListChecks, MousePointer2, NotebookPen, PenTool, Shapes, Users } from 'lucide-react';
import AppHeader from '@/shared/components/AppHeader';
import Footer from '@/shared/components/Footer';
import { Button } from '@/shared/components/ui/button';

const POINTS = [
    { icon: PenTool, title: 'Write by hand', text: 'Pressure-sensitive pen, highlighter and eraser. Your palm can rest on the screen.' },
    { icon: ListChecks, title: 'Type on the same page', text: 'Headings, lists and checklists sit right next to your handwriting.' },
    { icon: FileText, title: 'Mark up PDFs', text: 'Import a PDF, write on it, and save the result as a PDF again.' },
    { icon: Shapes, title: 'Think on a whiteboard', text: 'Shapes, arrows that stay connected, sticky notes and images on an endless board.' },
    { icon: Users, title: 'Draw together', text: 'Share a board and see each other’s cursors and changes as they happen.' },
    { icon: NotebookPen, title: 'Saved as you go', text: 'Every change is saved. If you go offline, it waits on your device until you are back.' },
];

export default function LandingPage() {
    return (
        <div className="min-h-dvh">
            <AppHeader />
            <main>
                <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
                    <div className="animate-rise">
                        <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">Notes and whiteboards, by hand or by keyboard</h1>
                        <p className="mt-5 max-w-lg text-lg text-muted-foreground">Kidraw gives you notebooks you can write and type in, and an endless whiteboard to draw on with others.</p>
                        <div className="mt-8 flex flex-wrap gap-3">
                            <Button asChild size="lg"><Link href="/auth/signin">Start for free</Link></Button>
                            <Button asChild size="lg" variant="outline"><Link href="/info/features">See what it does</Link></Button>
                        </div>
                    </div>
                    <Picture />
                </section>
                <section className="border-t bg-muted/40">
                    <ul className="mx-auto grid max-w-6xl gap-x-10 gap-y-10 px-4 py-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
                        {POINTS.map(({ icon: Icon, title, text }) => (
                            <li key={title} className="rise-on-scroll">
                                <Icon className="size-6 text-primary" />
                                <h2 className="mt-3 font-semibold">{title}</h2>
                                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                            </li>
                        ))}
                    </ul>
                </section>
            </main>
            <Footer />
        </div>
    );
}

/** A small notebook page and board, drawn with the app's own page style. */
function Picture() {
    return (
        <div aria-hidden className="relative mx-auto h-80 animate-rise [animation-delay:120ms] w-full max-w-md text-slate-800 sm:h-96">
            <div className="absolute top-0 right-0 h-56 w-72 rounded-2xl border bg-white bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:16px_16px] shadow-lg">
                <div className="absolute top-8 left-28 rounded-md bg-violet-200 px-5 py-3 text-xs font-medium">Idea</div>
                <svg className="absolute inset-0 size-full" fill="none" stroke="#475569" strokeWidth="2"><path d="M195 52h26v68m-5-7 5 7 5-7" /></svg>
                <div className="absolute top-32 left-48 rounded-md bg-emerald-200 px-4 py-3 text-xs font-medium">Plan</div>
                <span className="absolute top-20 left-52 ml-10 flex items-start text-rose-500"><MousePointer2 className="size-4 fill-current" /><span className="mt-3 rounded bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">Sam</span></span>
            </div>
            <div className="absolute bottom-0 left-0 h-72 w-60 -rotate-2 overflow-hidden rounded-xl border bg-white bg-[linear-gradient(transparent_23px,#dbe4f0_0)] [background-size:100%_24px] px-6 pt-6 text-sm leading-6 shadow-xl">
                <p className="font-bold">Photosynthesis</p>
                <p><span className="rounded bg-yellow-200 px-1">Light becomes sugar</span></p>
                <p>☑ Read chapter 4</p>
                <p>☐ Draw the cycle</p>
                <svg viewBox="0 0 180 110" className="mt-1 w-44" fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round">
                    <path d="M58 62c-4-26 18-44 42-34 22 9 24 40 4 52-17 10-42 2-46-18Z" /><path d="M20 24c10 8 18 14 30 24m-9-2 9 2-1-9" stroke="#dc2626" /><path d="M118 66c14 4 24 10 38 20m-9 0 9 0-3-8" stroke="#16a34a" /><path d="M74 58c6-10 14-10 22-4" />
                </svg>
                <Highlighter className="absolute right-4 bottom-4 size-5 text-violet-500" />
            </div>
        </div>
    );
}
