'use client';

import Link from 'next/link';
import { signOut, useSession } from 'next-auth/react';
import { useTheme } from 'next-themes';
import { CircleHelp, LogOut, Moon, Settings, Sun } from 'lucide-react';
import KidrawLogo from '@/shared/components/KidrawLogo';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/components/ui/avatar';
import { Button } from '@/shared/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu';

/** Header of every page outside the editors. */
export default function AppHeader() {
    const { data: session, status } = useSession();
    const { resolvedTheme, setTheme } = useTheme();
    const user = session?.user;
    return (
        <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
            <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
                <Link href="/" aria-label="Kidraw home"><KidrawLogo textClassName="text-lg font-bold tracking-tight" /></Link>
                <div className="ml-auto flex items-center gap-2">
                    <Button variant="ghost" size="icon" aria-label="Switch between light and dark" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
                        <Sun className="size-4 dark:hidden" /><Moon className="hidden size-4 dark:block" />
                    </Button>
                    {user ? (
                        <DropdownMenu>
                            <DropdownMenuTrigger aria-label="Account menu" className="rounded-full">
                                <Avatar className="size-8">
                                    <AvatarImage src={user.image ?? undefined} alt="" />
                                    <AvatarFallback>{(user.name ?? user.email ?? 'K').charAt(0).toUpperCase()}</AvatarFallback>
                                </Avatar>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-60">
                                <DropdownMenuLabel className="font-normal">
                                    <span className="block truncate text-sm font-medium">{user.name}</span>
                                    <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
                                </DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem asChild><Link href="/info/settings"><Settings />Settings</Link></DropdownMenuItem>
                                <DropdownMenuItem asChild><Link href="/info/help-center"><CircleHelp />Help and shortcuts</Link></DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={() => signOut({ callbackUrl: '/' })}><LogOut />Sign out</DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    ) : status === 'unauthenticated' && <Button asChild><Link href="/auth/signin">Sign in</Link></Button>}
                </div>
            </div>
        </header>
    );
}
