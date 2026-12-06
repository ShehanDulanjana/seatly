import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState,useEffect,type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { pageHead } from '@/features/seatly/data';
export const Route=createFileRoute('/reset-password')({head:()=>pageHead('Reset your password · Seatly','Securely set a new password for your Seatly account.'),component:ResetPage});
function ResetPage(){const [recovery,setRecovery]=useState(false);const [password,setPassword]=useState('');const [repeat,setRepeat]=useState('');const [error,setError]=useState('');const [busy,setBusy]=useState(false);const navigate=useNavigate();
 useEffect(()=>{setRecovery(new URLSearchParams(window.location.hash.slice(1)).get('type')==='recovery');},[]);
 async function submit(e:FormEvent){e.preventDefault();if(!recovery){setError('Open the password-reset link from your email.');return;}if(password.length<8||password!==repeat){setError('Use at least 8 characters and make sure both passwords match.');return;}setBusy(true);const result=await supabase.auth.updateUser({password});setBusy(false);if(result.error){setError(result.error.message);return;}void navigate({to:'/auth',search:{next:'/'}});}
 return <main className="page-width flex min-h-[70vh] items-center justify-center"><form onSubmit={submit} className="w-full max-w-sm space-y-5"><p className="eyebrow">A fresh start</p><h1 className="text-2xl font-bold">Set a new password</h1><label className="form-label">New password<input className="form-input mt-2" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)}/></label><label className="form-label">Confirm password<input className="form-input mt-2" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>{error&&<p className="form-error" role="alert">{error}</p>}<Button type="submit" className="primary-action" disabled={busy}>{busy?'Updating…':'Update password'}</Button></form></main>;
}
