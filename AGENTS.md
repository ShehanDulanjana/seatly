
## Application architecture
- Keep Seatly's reusable UI, validation and query options under src/features/seatly; leaf routes supply loaders and page metadata so public event pages remain shareable.
- Use PostgreSQL RPC transactions for confirmation and cancellation, locking the event and enforcing a unique event/seat reservation key; this makes seat allocation atomic under concurrency.
- Expose only seat labels and occupied flags through the public availability RPC; reservations stay owner-readable and can only be changed through auth-validating database functions.
- Maintain one root session subscriber and sessionStorage event selections; this keeps sign-in state consistent and preserves temporary selections without reserving seats.
