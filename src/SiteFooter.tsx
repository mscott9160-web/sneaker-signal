import { contactEmail, routePaths } from "./routes";
import { Wordmark } from "./Wordmark";

export function SiteFooter() {
  return (
    <footer>
      <Wordmark href={routePaths.home} />
      <div className="footer-links">
        <a href={routePaths.privacy}>Privacy</a>
        <a href={routePaths.terms}>Terms</a>
        {contactEmail && <a href={`mailto:${contactEmail}`}>Contact</a>}
      </div>
      <span>© {new Date().getFullYear()}</span>
    </footer>
  );
}
