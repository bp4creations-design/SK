// Season setting choices, shared by server code and the (client) season form.

export const BET_LEAD_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Automatic (recommended)" },
  { value: "0", label: "When each challenge starts" },
  { value: "1", label: "1 day before each challenge" },
  { value: "2", label: "2 days before each challenge" },
  { value: "3", label: "3 days before each challenge" },
  { value: "7", label: "1 week before each challenge" },
  { value: "-1", label: "Any time once it's set up" },
];

export const CHALLENGE_LENGTHS: { days: number; label: string }[] = [
  { days: 1, label: "1 day" },
  { days: 2, label: "2 days" },
  { days: 3, label: "3 days" },
  { days: 4, label: "4 days" },
  { days: 5, label: "5 days" },
  { days: 7, label: "1 week" },
  { days: 10, label: "10 days" },
  { days: 14, label: "2 weeks" },
  { days: 21, label: "3 weeks" },
  { days: 28, label: "4 weeks" },
];
