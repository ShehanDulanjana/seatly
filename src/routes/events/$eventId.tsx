import { createFileRoute, notFound } from '@tanstack/react-router';
import { z } from 'zod';
import { SeatBooking } from '@/features/seatly/seat-booking';
import { eventPageOptions, pageHead, imageFor } from '@/features/seatly/data';
export const Route=createFileRoute('/events/$eventId')({loader:async({context,params})=>{if(!z.uuid().safeParse(params.eventId).success)throw notFound();const data=await context.queryClient.ensureQueryData(eventPageOptions(params.eventId));if(!data.events.some(e=>e.id===params.eventId))throw notFound();return data;},head:({loaderData,params})=>{const event=loaderData?.events.find(e=>e.id===params.eventId);return pageHead(event?`${event.title} · Seatly`:'Event unavailable · Seatly',event?.description??'Browse upcoming Seatly events.',event?imageFor(event.image_key):undefined);},component:EventPage});
function EventPage(){const {eventId}=Route.useParams();return <SeatBooking eventId={eventId}/>;}
