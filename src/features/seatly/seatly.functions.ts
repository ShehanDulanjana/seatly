import { createServerFn } from '@tanstack/react-start';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database } from '@/integrations/supabase/types';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const fetchEventPage=createServerFn({method:'GET'})
.inputValidator(z.object({eventId:z.uuid()}))
.handler(async({data})=>{
  const key=process.env['SUPABASE_PUBLISHABLE_KEY']; const url=process.env['SUPABASE_URL'];
  if(!key||!url) throw new Error('Event service is unavailable');
  const client=createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{
    const headers=new Headers(init?.headers); if(key.startsWith('sb_')&&headers.get('Authorization')===`Bearer ${key}`) headers.delete('Authorization'); headers.set('apikey',key); return fetch(input,{...init,headers});
  }}});
  const [events,seats]=await Promise.all([client.from('events').select('*').gt('starts_at',new Date().toISOString()).order('starts_at').limit(30),client.rpc('seat_availability',{p_event_id:data.eventId})]);
  if(events.error) throw new Error(events.error.message); if(seats.error) throw new Error(seats.error.message);
  return {events:events.data,seats:seats.data};
});
export const fetchMyBookings=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const {data,error}=await context.supabase.from('bookings').select('*, events(*)').eq('user_id',context.userId).order('created_at',{ascending:false}).limit(100);
  if(error) throw new Error(error.message); return data;
});
