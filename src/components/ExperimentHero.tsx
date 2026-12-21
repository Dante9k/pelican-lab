import { memo } from 'react';

/** Code-native illustration keeps the landing stage crisp without image downloads. */
export const ExperimentHero = memo(function ExperimentHero({ running }: { running: boolean }) {
  return (
    <section
      className={`experiment-hero ${running ? 'is-running' : ''}`}
      aria-labelledby="experiment-title"
    >
      <div className="hero-kicker">A SMALL TEST OF BIG IDEAS</div>
      <h1 id="experiment-title">
        What <em>if?</em>
      </h1>
      <div className="hero-margin-note">
        <span>THE QUESTION</span>
        <p>
          如果让 AI 画一只
          <br />
          骑自行车的鹈鹕？
        </p>
      </div>
      <svg
        className="hero-pelican"
        viewBox="0 0 620 400"
        role="img"
        aria-label="一只迎风骑行的鹈鹕，暖白羽毛、橙色长嘴和酸橙黄自行车"
      >
        <defs>
          <linearGradient id="hero-feather" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#fffef3" />
            <stop offset="1" stopColor="#c3c4b8" />
          </linearGradient>
          <linearGradient id="hero-beak" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#ffbc75" />
            <stop offset="1" stopColor="#f0834e" />
          </linearGradient>
        </defs>
        <ellipse cx="310" cy="357" rx="203" ry="11" fill="#000" opacity=".3" />
        <g
          className="hero-speed"
          fill="none"
          stroke="#777d67"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <path d="M102 143h49M66 161h61M90 179h39M464 291h42M493 311h32" />
        </g>
        <g fill="none" stroke="#b4b7a2" strokeWidth="1">
          <g className="wheel-spokes back-spokes">
            <path d="M184 221v128m-64-64h128m-109-45 90 90m-90 0 90-90M160 226l48 118m-83-83 118 48m-118 0 118-48m-83 83 48-118" />
          </g>
          <g className="wheel-spokes front-spokes">
            <path d="M435 221v128m-64-64h128m-109-45 90 90m-90 0 90-90M411 226l48 118m-83-83 118 48m-118 0 118-48m-83 83 48-118" />
          </g>
        </g>
        <g fill="none" stroke="#e6e8d7">
          <circle cx="184" cy="285" r="67" strokeWidth="8" />
          <circle cx="435" cy="285" r="67" strokeWidth="8" />
          <circle cx="184" cy="285" r="60" strokeWidth="1" />
          <circle cx="435" cy="285" r="60" strokeWidth="1" />
        </g>
        <g
          fill="none"
          stroke="#d8ef6a"
          strokeWidth="7"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d="m184 285 65-105 51 105H184l93-84h131l-108 84m108-84 27 84m-27-84-10-36" />
          <path d="m249 180-9-24" />
        </g>
        <path d="M221 155h39" stroke="#fffcec" strokeWidth="8" strokeLinecap="round" />
        <path
          d="m398 165-6-18 30-4q20-1 18 14"
          fill="none"
          stroke="#e8eadb"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle cx="300" cy="285" r="16" fill="#272c25" stroke="#e1e8b5" strokeWidth="3" />
        <path
          d="m300 285 30 14h14"
          fill="none"
          stroke="#e8eadb"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="m279 198-24 31 47 42m23-79 26 22 43-48"
          fill="none"
          stroke="#eaa164"
          strokeWidth="10"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d="m294 274 24 2m73-108 18-5"
          stroke="#f6be7b"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path d="m174 134-38-23 16 45 35 17" fill="#d2d6c3" stroke="#20251f" strokeWidth="3" />
        <path
          d="M169 143c7-49 53-65 100-39 24 13 42 34 59 15 10-11-1-36 3-67 5-34 51-44 71-19 14 18 9 40-10 48l-9 66c-3 36-26 62-70 68-62 8-126-8-144-72Z"
          fill="url(#hero-feather)"
          stroke="#262b22"
          strokeWidth="3"
        />
        <path d="M183 139c40-29 77 44 129 27-10 32-66 34-100 9Z" fill="#b4bba6" />
        <path
          d="M189 140c37-16 68 42 112 31m-102-22c28-1 46 35 78 32m-67-19c14 11 31 21 47 23"
          fill="none"
          stroke="#e7eadb"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M389 53 529 77 392 112c-24-11-29-34-3-59Z"
          fill="url(#hero-beak)"
          stroke="#3c3624"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="m389 53 140 24-151 3"
          fill="#f8cb80"
          stroke="#3c3624"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="379" cy="43" r="5.5" fill="#24271e" />
        <circle cx="380" cy="41" r="1.5" fill="white" />
        <path d="m343 25-11-12m22 7-3-13" stroke="#f4f2df" strokeWidth="4" strokeLinecap="round" />
        <path d="M340 100c-22 0-36-12-52-9l-15 18c19-3 29 15 62 7Z" fill="#d8ef6a" />
        <path d="m294 94-59-10 22 16-29 10 51 6" fill="#d8ef6a" />
      </svg>
      <div className="hero-side-label">
        <span>ONE PROMPT.</span>
        <span>MANY POSSIBILITIES.</span>
        <i>Made of code. Full of character.</i>
      </div>
      <div className="hero-caption">
        <h2>一只鹈鹕，千种想象。</h2>
        <p>把同一道题交给不同模型，让创造力自己说话。</p>
      </div>
      <span className="hero-bottom-label">PELICAN RIDING A BICYCLE</span>
      <span className="hero-bottom-label right">SVG / CREATIVE BENCHMARK</span>
    </section>
  );
});
