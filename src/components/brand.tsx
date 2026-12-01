import Image from "next/image";

/** Tamaño (px) de cada logo, para mantener la proporción. */
const LOGOS = {
  /** Encabezados: «Petrus Tech». */
  main: { file: "petrustech", w: 812, h: 160 },
  /** Pantallas de carga y espera: «Powered by Petrus Tech». */
  powered: { file: "powered-petrustech", w: 746, h: 160 },
} as const;

/**
 * Logo de Petrus Tech (dueña del producto Petrus QR).
 * `dark` = versión clara para fondos oscuros (visor).
 */
export function Brand({
  className = "",
  dark = false,
  height = 32,
  label = true,
  priority = false,
  variant = "main",
}: {
  className?: string;
  dark?: boolean;
  height?: number;
  /** Muestra el sufijo "QR" al lado del logo. */
  label?: boolean;
  priority?: boolean;
  variant?: keyof typeof LOGOS;
}) {
  const logo = LOGOS[variant];
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <Image
        src={`/brand/${logo.file}${dark ? "-dark" : ""}.png`}
        alt={variant === "powered" ? "Powered by Petrus Tech" : "Petrus Tech"}
        width={Math.round((height * logo.w) / logo.h)}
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
