/**
 * Navigation domain models - Business entities for navigation structure
 */

export interface NavItem {
  id: string;
  label: string;
  icon: string;  // Icon identifier (UI concern handled by components)
  route?: string;
  disabled?: boolean;
  /** When false, routerLinkActive matches sub-routes too. Defaults to true. */
  exactMatch?: boolean;
}

export interface SidebarAction {
  id: string;
  label: string;
  icon: string;  // Icon identifier (UI concern handled by components)
}
