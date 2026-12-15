<!-- A panorama for the cover. The wide left shore can be cropped on a phone. -->
<svg aria-hidden="true" viewBox="0 0 900 280" preserveAspectRatio="none" fill="none">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#18183f" />
      <stop offset=".43" stop-color="#6258af" />
      <stop offset=".68" stop-color="#f89a98" />
      <stop offset=".85" stop-color="#ffce91" />
    </linearGradient>
    <linearGradient id="lake" x2="0" y2="1">
      <stop stop-color="#f89699" />
      <stop offset=".5" stop-color="#896ccc" />
      <stop offset="1" stop-color="#3d3885" />
    </linearGradient>
    <linearGradient id="shade">
      <stop stop-color="#141435" stop-opacity=".85" />
      <stop offset=".77" stop-color="#171437" stop-opacity="0" />
    </linearGradient>
    <linearGradient id="sun" x2="0" y2="1">
      <stop stop-color="#fff5c3" />
      <stop offset="1" stop-color="#ffbd79" />
    </linearGradient>
    <radialGradient id="haze">
      <stop stop-color="#ffd48d" stop-opacity=".94" />
      <stop offset="1" stop-color="#fc948a" stop-opacity="0" />
    </radialGradient>
    <path id="star" d="M0 -7 Q.9 -1 5 0 Q1 1 0 7 Q-1 1 -5 0 Q-1 -1 0 -7" fill="#fff6cb" />
    <path id="pine" d="M0 0l-6 22 3-2-8 17 6-2-11 20 13-4v12h6V51l12 4-9-20 5 2-8-17 3 2z" />
  </defs>
  <path fill="url(#sky)" d="M0 0h900v280H0z" />
  <circle cx="723" cy="158" r="189" fill="url(#haze)" />
  <g stroke="#fff9db" stroke-width="2.2" stroke-linecap="round" opacity=".72">
    <path
      d="M156 35h.1M277 22h.1M212 167h.1M325 92h.1M445 56h.1M494 28h.1M623 18h.1M642 83h.1M783 45h.1M884 63h.1M812 73h.1M677 30h.1M395 112h.1M615 114h.1M386 24h.1M529 101h.1M870 17h.1"
    />
  </g>
  <use href="#star" x="462" y="85" /><use href="#star" x="660" y="52" />
  <use href="#star" x="822" y="27" /><use href="#star" x="227" y="48" />
  <path d="M525 76 Q562 43 617 15 Q567 44 526 78Z" fill="#fff1d2" opacity=".7" />
  <use href="#star" x="525" y="77" />
  <circle cx="723" cy="157" r="72" stroke="#ffe0bf" stroke-opacity=".38" />
  <circle cx="723" cy="157" r="62" fill="url(#sun)" />
  <path
    d="M456 149q46-1 76-5l11-3 17 1 24-4 92 8-47 3zm291-24 47-8 21 3 37 2-49 4z"
    fill="#ffddc6"
    opacity=".55"
  />
  <path
    d="M0 188L383 153 416 162 449 154 484 164 552 134 579 150 588 148 671 184 709 188 764 159 790 166 849 120 900 101V214H0z"
    fill="#9c598f"
  />
  <path
    d="M0 151L165 104 328 167 411 156 474 177 523 168 583 182 606 177 626 185 718 202 745 188 787 178 827 156 900 151V217H0Z"
    fill="#614695"
  />
  <path d="M0 203H900V280H0z" fill="url(#lake)" />
  <path
    d="M625 205h151l-37 3 32 2-86 2 24-2zm62 12h70l-27 3-33-1zm23 7h30l-11 3h-33zm5 9h23l-31 2zm-57-19h18l-19 1zm-90 13h78l-62 2z"
    fill="#ffe2a6"
  />
  <path
    d="M0 163L298 201Q419 149 492 188T668 212L525 222 437 221 0 252ZM900 143Q855 143 817 183L753 207H900Z"
    fill="#353577"
  />
  <g fill="#202258">
    <use href="#pine" transform="translate(485 174) scale(.93)" />
    <use href="#pine" transform="translate(501 181) scale(.76)" />
    <use href="#pine" transform="translate(464 154) scale(1.37)" />
    <use href="#pine" transform="translate(513 201) scale(.5)" />
    <path d="M0 132Q188 180 303 177T493 223L610 245 465 263H0Z" />
  </g>
  <path d="M0 0h900v280H0z" fill="url(#shade)" />
  <g fill="#121538">
    <use href="#pine" transform="translate(868 101) scale(2.2)" />
    <use href="#pine" transform="translate(841 153) scale(1.53)" />
    <use href="#pine" transform="translate(897 68) scale(3)" />
    <path
      d="M0 211Q137 193 253 231T540 273L682 284H0ZM900 188Q842 196 807 227L773 233 747 247 712 252 676 270 610 280H900Z"
    />
    <!-- A little sable watching the sun. -->
    <path
      d="M778 236q-10-9-7-27l-10-6-4-7 9-4q0-9 5-11-3-15 9-8l5 4q12-9 13 3l-2 7q-1 12-6 17 17 12 14 26 12-8 24-4 17 6 6 11-10-5-21 1-15 10-35-2Z"
    />
    <circle cx="768" cy="195" r="1.5" fill="#ffd4ac" />
  </g>
</svg>

<style>
  svg {
    block-size: 100%;
    inline-size: max(100%, 37rem);
    inset-block: 0;
    inset-inline-end: 0;
    position: absolute;
  }
</style>
