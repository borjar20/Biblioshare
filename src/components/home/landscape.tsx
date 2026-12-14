import { useId, useState } from "react";
import Image from "next/image";
import type { Scene } from "@/lib/home/scene";

const palettes = {
  orbit: ["#17172e", "#755185", "#ffa665", "#673856", "#341f39", "#191424"],
  forest: ["#122c42", "#397482", "#bbdab4", "#346065", "#1e4146", "#0e252d"],
  city: ["#11182f", "#514360", "#e77a52", "#473343", "#231e32", "#151524"],
  coast: ["#484679", "#da7b7f", "#ffd491", "#985372", "#623751", "#30233d"],
};

function repeat(count: number, draw: (n: number) => string) {
  return Array.from({ length: count }, (_, i) => draw(i)).join("");
}
const stars = repeat(120, (i) => `M${(i * 137) % 1200} ${(i * i * 31) % 171}h${1 + (i % 3)}`);
const pines = repeat(62, (i) => {
  const h = 25 + ((i * 31) % 58),
    w = Math.round(h * 0.25);
  return `M${i * 20} 300l${w} -${h} ${w} ${h}z`;
});
const skyline = repeat(45, (i) => `M${i * 27} 300v-${76 + ((i * 73) % 106)}h29V300z`);
const lights = repeat(240, (i) => `M${(i * 173) % 1200} ${228 + ((i * i * 17) % 69)}h5`);

// Una única ilustración en el DOM, con identificadores locales para los degradados.
export function Landscape({ scene }: { scene: Scene }) {
  const id = useId();
  const [failed, setFailed] = useState(false);
  const { theme, backdrop, hue, position } = scene;
  const colors = theme === "dusk" ? null : palettes[theme];
  const x = 840 + (position - 72) * 10;
  return (
    <div className="live-landscape" aria-hidden="true">
      <div style={{ filter: `hue-rotate(${hue}deg)`, backgroundPositionX: position + "%" }}>
        {colors && (
          <svg viewBox="0 0 1200 300" preserveAspectRatio="xMaxYMid slice">
            <defs>
              <linearGradient id={id + "sky"} x2="0" y2="1">
                <stop stopColor={colors[0]} />
                <stop offset=".48" stopColor={colors[1]} />
                <stop offset=".76" stopColor={colors[2]} />
              </linearGradient>
              <radialGradient id={id + "glow"}>
                <stop stopColor="#fff5c3" stopOpacity=".65" />
                <stop offset="1" stopColor="#fff3ba" stopOpacity="0" />
              </radialGradient>
              <pattern id={id + "windows"} width="21" height="32" patternUnits="userSpaceOnUse">
                <path d="M2 5h4m6 0h4M2 14h4m6 10h4" stroke="#ffd798" strokeWidth="3" opacity=".58" />
              </pattern>
            </defs>
            <rect width="1200" height="300" fill={`url(#${id}sky)`} />
            <path d={stars} stroke="#fff9cd" opacity=".6" />
            <circle cx={x} cy="112" r="152" fill={`url(#${id}glow)`} />
            <circle cx={x} cy="112" r={theme === "orbit" ? 77 : 43} fill="#fff3c6" />
            {theme === "orbit" && (
              <g transform={`translate(${x} 112) rotate(-19)`}>
                <path
                  d="M-75 -17C-310 -14 -176 47 64 25S210 -28 75 -18C199 -9 167 9 0 12S-198 -7 -75 -17"
                  fill="#ffb983"
                />
                <ellipse rx="174" ry="25" fill="none" stroke="#ffd2b3" strokeWidth="2" />
                <circle cx="-192" cy="-79" r="13" fill="#ef837c" />
              </g>
            )}
            <path
              fill={colors[3]}
              d="M0 224L510 60 625 130 718 97 807 178 854 135 908 181 970 159 993 174 1080 111 1200 170V300H0Z"
            />
            {theme === "city" ? (
              <>
                <path d={skyline} fill={colors[4]} />
                <path d={skyline} fill={`url(#${id}windows)`} />
                <path
                  fill={colors[5]}
                  d="M0 242H760V183H835V215H944V191H1030V92H1040V72H1050V47H1054V72H1063V92H1072V235H1130V145H1200V300H0Z"
                />
                <path d={lights} stroke="#ffba72" strokeWidth="3" opacity=".65" />
                <path
                  d="M1037 113h28m-28 9h28m-28 9h28m-28 9h28M775 195h41"
                  stroke="#f59754"
                  strokeWidth="4"
                />
                <path
                  d="M632 0Q898 152 1250 18M632 0Q898 207 1250 18"
                  fill="none"
                  stroke={colors[5]}
                  strokeWidth="2"
                />
              </>
            ) : theme === "orbit" ? (
              <>
                <path fill={colors[4]} d="M0 205Q540 273 758 208T1200 229V300H0Z" />
                <path fill={colors[5]} d="M0 269Q582 166 850 254T1200 224V300H0Z" />
                <path fill={colors[5]} d="M1070 263l26 -121 16 -9 15 116 10 -53 12 3 6 75Z" />
              </>
            ) : (
              <>
                <path fill={colors[4]} d="M0 200L653 135Q837 234 963 201T1200 121V300H0Z" />
                <path fill={colors[1]} d="M0 214H1200V300H0Z" />
                <path
                  d={repeat(28, (i) => `M${x - 45 + ((i * 17) % 53)} ${216 + i * 3}h${12 + ((i * 23) % 60)}`)}
                  stroke="#ffe8b1"
                  strokeWidth="2"
                  opacity=".55"
                />
                {theme === "forest" ? (
                  <>
                    <path d={pines} transform="translate(0 40) scale(1 .58)" fill={colors[4]} />
                    <path d={pines} transform="translate(1040 -104) scale(1.7 1.4)" fill={colors[5]} />
                    <path d={pines} transform="translate(-410 -45) scale(1 1.2)" fill={colors[5]} />
                  </>
                ) : (
                  <>
                    <path fill="#ffeac4" d="M956 223v-79l-42 79zm6 0v-58l29 58z" />
                    <path
                      fill={colors[5]}
                      d="M904 226h94l-13 12h-66zM1030 300l82-84 88-19v103zM1130 224l7-80h18l8 80zM1128 139l18-21 17 21z"
                    />
                    <path stroke="#ffe6aa" strokeWidth="6" d="M1137 144h19" />
                  </>
                )}
                <path fill={colors[5]} d="M0 206L714 240 884 288 1043 263 1200 241V300H0Z" />
              </>
            )}
          </svg>
        )}
      </div>
      {backdrop && !failed && (
        <Image fill sizes="100vw" alt="" src={backdrop} onError={() => setFailed(true)} />
      )}
    </div>
  );
}
