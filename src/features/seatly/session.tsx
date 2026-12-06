import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
const SessionContext=createContext<{user:User|null;ready:boolean}>({user:null,ready:false});
export function SessionProvider({children}:{children:ReactNode}) {
 const [user,setUser]=useState<User|null>(null); const [ready,setReady]=useState(false); const router=useRouter(); const queryClient=useQueryClient();
 useEffect(()=>{
  let live=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event!=='SIGNED_IN'&&event!=='SIGNED_OUT'&&event!=='USER_UPDATED') return;
   setUser(session?.user??null); setReady(true); void router.invalidate();
   if(event!=='SIGNED_OUT') void queryClient.invalidateQueries();
  });
  void supabase.auth.getUser().then(({data})=>{if(live){setUser(data.user);setReady(true);}});
  return ()=>{live=false;subscription.unsubscribe();};
 },[router,queryClient]);
 return <SessionContext.Provider value={{user,ready}}>{children}</SessionContext.Provider>;
}
export const useSession=()=>useContext(SessionContext);
