import Link from 'next/link';

const LINKS = [
    ['Features', '/info/features'],
    ['Help', '/info/help-center'],
    ['Privacy', '/info/privacy-policy'],
    ['Terms', '/info/terms-of-service'],
] as const;

export default function Footer() {
    return (
        <footer className="border-t">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-8 text-sm text-muted-foreground sm:px-6">
                <p className="mr-auto">© {new Date().getFullYear()} Kidraw</p>
                {LINKS.map(([label, href]) => <Link key={href} href={href} className="hover:text-foreground">{label}</Link>)}
            </div>
        </footer>
    );
}
