import { ISSUE_KIND_LABELS, PRIORITIES, PRIORITY_LABELS, type IssueKind, type NewsKind, type Priority } from '@barrow/shared';
import { Ban, Bandage, CloudRainWind, Construction, Cylinder, Footprints, Hammer, HardHat, Lock, Megaphone, PackageX, Ruler, TriangleAlert, Truck } from 'lucide-react';

type Icon = React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
export const ISSUE_ICONS: Record<IssueKind, Icon> = { hazard: TriangleAlert, near_miss: Footprints, injury: Bandage, damage: Hammer, theft: Lock, delivery: PackageX, defect: Ruler };
export const NEWS_ICONS: Record<NewsKind, Icon> = { crane_lift: Construction, road_closure: Ban, concrete_pour: Cylinder, weather: CloudRainWind, toolbox_talk: HardHat, delivery: Truck, general: Megaphone };
export const kindOptions = Object.entries(ISSUE_KIND_LABELS).map(([value, label]) => ({ value, label }));
export const priorityOptions = [...PRIORITIES].reverse().map((p: Priority) => ({ value: p, label: PRIORITY_LABELS[p] }));
