/**
 * Escape closes the phone navigation drawer and returns focus to the menu
 * button. Docusaurus leaves the drawer open on Escape.
 */
import ExecutionEnvironment from '@docusaurus/ExecutionEnvironment';

if (ExecutionEnvironment.canUseDOM) {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !document.querySelector('.navbar-sidebar--show')) return;
    document.querySelector('.navbar-sidebar__close')?.click();
    document.querySelector('.navbar__toggle')?.focus();
  });
}
