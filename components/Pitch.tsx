export function Pitch() {
  return (
    <div>
      <h1 className="text-4xl font-black leading-tight tracking-tight md:text-5xl">
        Post your wins.<br />
        <span className="text-win">Beat your friends.</span>
      </h1>
      <ul className="mt-6 grid gap-3 text-muted">
        <li><b className="text-foreground">The feed:</b> show off the slips that cashed.</li>
        <li><b className="text-foreground">Groups:</b> everyone gets the same token bankroll each week and bets on live DraftKings lines.</li>
        <li><b className="text-foreground">Head-to-head:</b> challenge a friend directly with the house edge removed. Winner takes the pot.</li>
        <li><b className="text-foreground">Weekly crown:</b> most tokens on Sunday night wins the week.</li>
      </ul>
      <p className="mt-6 text-xs text-muted">No real money. Tokens are just for bragging rights.</p>
    </div>
  );
}
