export function Pitch() {
  return (
    <div>
      <h1 className="text-4xl font-black leading-tight tracking-tight md:text-5xl">
        Post your wins.<br />
        <span className="text-gold">Rule your rivals.</span>
      </h1>
      <ul className="mt-6 grid gap-3 text-muted">
        <li><b className="text-foreground">The feed:</b> show off the slips that cashed, follow the bettors you like.</li>
        <li><b className="text-foreground">Teams:</b> join communities for your sport, your team or your crew, and post there.</li>
        <li><b className="text-foreground">Team Rivalry:</b> fantasy-style leagues where everyone gets the same tokens each week and bets live DraftKings lines.</li>
        <li><b className="text-foreground">Head-to-head:</b> challenge a rival directly with the house edge removed. Winner takes the pot.</li>
        <li><b className="text-foreground">Weekly crown:</b> most tokens on Sunday night wins the week.</li>
      </ul>
      <p className="mt-6 text-xs text-muted">No real money. Tokens are just for bragging rights.</p>
    </div>
  );
}
