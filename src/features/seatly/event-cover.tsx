import { coverPhotoUrl } from "./cover-photos";
import { imageFor, type Event } from "./data";

export function EventCover({
  event,
  className,
}: {
  event: Pick<Event, "image_key" | "cover_path">;
  className: string;
}) {
  const fallback = imageFor(event.image_key);
  const photo = event.cover_path ? coverPhotoUrl(event.cover_path) : undefined;
  return (
    <img
      key={photo ?? fallback}
      className={className}
      src={photo ?? fallback}
      alt=""
      onError={
        photo
          ? (event) => {
              if (event.currentTarget.getAttribute("src") !== fallback)
                event.currentTarget.src = fallback;
            }
          : undefined
      }
    />
  );
}
