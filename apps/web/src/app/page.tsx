import Link from 'next/link';

export default function LandingPage() {
  return (
    <main>
      <section className="shell grid min-h-[620px] items-center gap-10 py-16 md:grid-cols-[1.05fr_.95fr]">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#dfe6df] bg-white px-4 py-2 text-sm font-semibold text-forest">
            <span className="h-2 w-2 rounded-full bg-forest" /> A better place to talk things through
          </div>
          <h1 className="max-w-2xl text-5xl font-black leading-[1.06] tracking-[-.05em] sm:text-6xl">
            Good ideas grow in <span className="text-forest">good company.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-muted">
            Find your people, trade what you know, and make progress together. A calm, useful home for the conversations that matter.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className="button-primary">Find your community <span aria-hidden="true">→</span></Link>
            <Link href="/feed" className="rounded-full border border-[#dfe6df] bg-white px-5 py-3 font-bold">Explore discussions</Link>
          </div>
          <div className="mt-10 flex items-center gap-3 text-sm text-muted">
            <div className="flex -space-x-2">
              {['#d8ef9f', '#badcc7', '#f4d0a6', '#d2c8ef'].map((color, i) => <span key={color} className="grid h-8 w-8 place-items-center rounded-full border-2 border-canvas text-xs font-bold text-ink" style={{ backgroundColor: color }}>{['M', 'J', 'A', 'K'][i]}</span>)}
            </div>
            <span>Small communities. Big conversations.</span>
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-[500px]">
          <div className="absolute -left-5 top-6 h-24 w-24 rounded-full bg-lime/70 blur-2xl" />
          <div className="absolute -right-4 bottom-3 h-32 w-32 rounded-full bg-[#c4e5d2] blur-2xl" />
          <div className="panel relative p-5 sm:p-7">
            <div className="flex items-center justify-between">
              <div><p className="text-sm font-bold">Today in the community</p><p className="mt-1 text-xs text-muted">A few good conversations</p></div>
              <span className="rounded-full bg-[#eef6e6] px-3 py-1 text-xs font-bold text-forest">LIVE</span>
            </div>
            <article className="mt-6 rounded-2xl bg-canvas p-5">
              <span className="text-xs font-bold uppercase tracking-wider text-forest">Design & craft</span>
              <h2 className="mt-2 text-xl font-bold leading-snug">What tiny habit made the biggest difference to your work?</h2>
              <p className="mt-3 text-sm leading-6 text-muted">Sometimes the smallest changes have the most staying power...</p>
              <div className="mt-5 flex items-center justify-between text-xs font-semibold text-muted"><span>by Morgan Ellis</span><span>♡ 24&nbsp;&nbsp; · &nbsp;12 replies</span></div>
            </article>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#e6ebe6] p-4"><span className="text-lg">✦</span><p className="mt-2 text-sm font-bold">Useful by nature</p><p className="mt-1 text-xs text-muted">Less noise, more signal.</p></div>
              <div className="rounded-2xl border border-[#e6ebe6] p-4"><span className="text-lg">⌁</span><p className="mt-2 text-sm font-bold">Made for people</p><p className="mt-1 text-xs text-muted">Conversations that connect.</p></div>
            </div>
          </div>
        </div>
      </section>
      <section className="border-y border-[#e6ebe6] bg-white py-14">
        <div className="shell grid gap-8 sm:grid-cols-3">
          {[['01', 'Start with curiosity', 'Ask a question, share a lesson, or bring a half-formed idea.'], ['02', 'Find your people', 'Join topic channels and meet others who care about the same things.'], ['03', 'Make it meaningful', 'Build on thoughtful replies and keep the good conversations going.']].map(([n, title, copy]) => (
            <div key={n}><p className="text-sm font-black text-forest">{n} /</p><h2 className="mt-3 text-xl font-bold">{title}</h2><p className="mt-2 leading-7 text-muted">{copy}</p></div>
          ))}
        </div>
      </section>
    </main>
  );
}
