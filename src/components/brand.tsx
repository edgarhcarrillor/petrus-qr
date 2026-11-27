import Image from "next/image";

/** Logo PetrusCore. `dark` = versión para fondos oscuros (visor). */
export function Brand({
  className = "",
  dark = false,
  height = 32,
  label = true,
  priority = false,
}: {
  className?: string;
  dark?: boolean;
  height?: number;
  /** Muestra el sufijo "QR" al lado del logo. */
  label?: boolean;
  priority?: boolean;
}) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <Image
        src={dark ? "/brand/petruscore-dark.png" : "/brand/petruscore.png"}
        alt="PetrusCore"
        width={Math.round((height * 741) / 160)}
        height={height}
        priority={priority}
        className="w-auto select-none"
        style={{ height }}
        draggable={false}
      />
      {label && (
        <span
          className={`rounded-md px-1.5 py-0.5 text-xs font-bold tracking-wide ${
            dark ? "bg-white/15 text-white" : "bg-brand text-white"
          }`}
        >
          QR
        </span>
      )}
    </div>
  );
}
