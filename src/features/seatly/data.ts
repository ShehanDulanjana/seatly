import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import type { Tables } from '@/integrations/supabase/types';
import jazz from '@/assets/jazz.asset.json';
import orchestra from '@/assets/orchestra.asset.json';
import design from '@/assets/design.asset.json';
import { fetchEventPage, fetchMyBookings } from './seatly.functions';
export type Event = Tables<'events'>;
export type Seat = {label:string; booked:boolean};
export const FIRST_EVENT = '11111111-1111-4111-8111-111111111111';
export const ROWS = ['A','B','C','D','E','F'];
export const MAX_SEATS = 4;
export const bookingInput = z.object({eventId:z.uuid(),seats:z.array(z.string().regex(/^[A-F]([1-9]|10)$/)).min(1).max(MAX_SEATS).refine(s=>new Set(s).size===s.length)});
export const bookingResult = z.discriminatedUnion('ok',[
  z.object({ok:z.literal(true),reference:z.string(),id:z.string(),seats:z.array(z.string())}),
  z.object({ok:z.literal(false),conflicts:z.array(z.string())}),
]);
export function imageFor(key:string) { return key==='orchestra'?orchestra.url:key==='design'?design.url:jazz.url; }
export function dateFor(value:string) { return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Colombo'}).format(new Date(value)); }
export function timeFor(value:string) { return new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Colombo'}).format(new Date(value)); }
export function toggleSeat(selection:string[],label:string,booked:boolean) {
  if(booked) return selection;
  if(selection.includes(label)) return selection.filter(s=>s!==label);
  return selection.length<MAX_SEATS?[...selection,label].sort():selection;
}
export function remainingSelection(selection:string[],availability:Seat[]) { return selection.filter(s=>availability.some(a=>a.label===s&&!a.booked)); }
export const eventPageOptions=(eventId:string)=>queryOptions({queryKey:['event-page',eventId],queryFn:()=>fetchEventPage({data:{eventId}}),staleTime:15_000});
export const myBookingsOptions=()=>queryOptions({queryKey:['my-bookings'],queryFn:()=>fetchMyBookings(),staleTime:0});
export function pageHead(title:string,description:string,image?:string) { return {meta:[{title},{name:'description',content:description},{property:'og:title',content:title},{property:'og:description',content:description},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'},...(image?.startsWith('https://')?[{property:'og:image',content:image},{name:'twitter:image',content:image}]:[])]}; }
