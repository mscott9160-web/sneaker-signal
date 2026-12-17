/** The site name and logo, shown at the top and bottom of every page. */
export function Wordmark({ href }: { href: string }) {
  return (
    <a className="wordmark" href={href}>
      <img src="/favicon.svg" alt="" width="24" height="24" />
      <span>
        Sneaker <i>Signal</i>
      </span>
    </a>
  );
}
