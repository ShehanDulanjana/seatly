import { createFileRoute } from '@tanstack/react-router';
import { SeatBooking } from '@/features/seatly/seat-booking';
import { FIRST_EVENT, eventPageOptions, pageHead, imageFor } from '@/features/seatly/data';
export const Route=createFileRoute('/')({loader:({context})=>context.queryClient.ensureQueryData(eventPageOptions(FIRST_EVENT)),head:()=>pageHead('Seatly · Your seat, your experience','Discover upcoming events, choose your exact seats and confirm a free booking with Seatly.',imageFor('jazz')),component:Index});
function Index(){return <SeatBooking eventId={FIRST_EVENT}/>;}
