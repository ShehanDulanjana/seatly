import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';
import { AuthForm } from '@/features/seatly/auth-form';
import { pageHead } from '@/features/seatly/data';
export const Route=createFileRoute('/auth')({validateSearch:z.object({next:z.string().optional()}),head:()=>pageHead('Sign in · Seatly','Sign in or create a Seatly account to reserve your free seats.'),component:AuthPage});
function AuthPage(){const {next}=Route.useSearch();const navigate=useNavigate();
 function done(){if(next==='/bookings'){void navigate({to:'/bookings'});return;}const match=next?.match(/^\/events\/([a-f0-9-]{36})$/i);if(match?.[1]){void navigate({to:'/events/$eventId',params:{eventId:match[1]}});return;}void navigate({to:'/'});}
 return <main className="page-width flex min-h-[70vh] items-center justify-center py-16"><div className="w-full max-w-sm"><p className="eyebrow mb-6">Your next experience awaits</p><AuthForm onSuccess={done}/></div></main>;
}
