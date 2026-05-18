import { CarbonIconName } from './ui.types';

export interface NavItem {
  id: string;
  label: string;
  icon: CarbonIconName;
  route?: string;
  disabled?: boolean;
}

export interface SidebarAction {
  id: string;
  label: string;
  icon: CarbonIconName;
}
