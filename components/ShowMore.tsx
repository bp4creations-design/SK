// "Show N more" without JavaScript: a hidden checkbox in the section, and extra rows that
// appear when it's checked. Put `group/more` on the section, EXTRA (or EXTRA_ROW for table
// rows) on the items to tuck away, and <ShowMore> where the toggle should sit.

/** For list items and blocks beyond the first few. */
export const EXTRA = "hidden group-has-[.more-toggle:checked]/more:block";
/** For table rows beyond the first few. */
export const EXTRA_ROW = "hidden group-has-[.more-toggle:checked]/more:table-row";

/** `noun` is singular ("bet"); it gets an "s" when there are more than one. */
export function ShowMore({ count, noun }: { count: number; noun: string }) {
  if (count <= 0) return null;
  return (
    <label className="block cursor-pointer border-t border-line px-4 py-2.5 text-sm font-semibold text-brand hover:underline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-brand">
      <input type="checkbox" className="more-toggle sr-only" />
      <span className="group-has-[.more-toggle:checked]/more:hidden">
        Show {count} more {count === 1 ? noun : `${noun}s`} ▾
      </span>
      <span className="hidden group-has-[.more-toggle:checked]/more:inline">Show less ▴</span>
    </label>
  );
}
