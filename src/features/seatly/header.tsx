import { Link, useNavigate } from '@tanstack/react-router';
import { Armchair, ArrowUpRight, LogOut, Ticket } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useSession } from './session';
export function Header() {
 const {user}=useSession();const navigate=useNavigate();const queryClient=useQueryClient();
 async function signOut(){await queryClient.cancelQueries();queryClient.clear();await supabase.auth.signOut();await navigate({to:'/auth',search:{next:'/'},replace:true});}
 return <header className="app-header"><div className="page-width flex h-full items-center justify-between gap-4"><Link to="/" className="wordmark" aria-label="Seatly home"><Armchair className="brand-icon"/>seatly<span className="text-primary">.</span></Link><nav className="flex items-center gap-7 max-sm:gap-4"><Link to="/" className="header-link" activeOptions={{exact:true}}>Events</Link><Link to="/bookings" className="header-link">My bookings</Link></nav><div>{user?<Button variant="ghost" size="icon" onClick={signOut} title="Sign out" aria-label="Sign out"><LogOut/></Button>:<Button asChild variant="outline" className="max-sm:px-3"><Link to="/auth" search={{next:'/'}}>Sign in <ArrowUpRight className="max-sm:hidden"/></Link></Button>}</div></div></header>;
}
export function Footer(){return <footer className="site-footer"><div className="page-width flex flex-wrap items-center justify-between gap-4"><span>© {new Date().getFullYear()} Seatly. Good moments start with a great seat.</span><span className="flex items-center gap-2"><Ticket className="size-3.5"/> Your seat. Your experience.</span></div></footer>;}
