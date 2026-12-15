import { contactEmail, routePaths } from "./routes";

export function SiteFooter() {
  return (
    <footer>
      <a className="wordmark" href={routePaths.home}>
        <span>SNKR</span>
        <i>signal</i>
      </a>
      <div className="footer-links">
        <a href={routePaths.privacy}>Privacy</a>
        <a href={routePaths.terms}>Terms</a>
        {contactEmail && <a href={`mailto:${contactEmail}`}>Contact</a>}
      </div>
      <span>© {new Date().getFullYear()}</span>
    </footer>
  );
}
