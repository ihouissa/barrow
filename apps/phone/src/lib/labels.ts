import type { IssueKind, NewsKind } from '@barrow/shared';
import { Ban, CloudRainWind, Construction, HardHat, Hammer, Lock, Megaphone, PackageX, Ruler, Truck, Bandage, TriangleAlert, Cylinder, Footprints } from 'lucide-react';
import type { ComponentType } from 'react';

type Icon = ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
export const ISSUE_ICONS: Record<IssueKind, Icon> = { hazard: TriangleAlert, near_miss: Footprints, injury: Bandage, damage: Hammer, theft: Lock, delivery: PackageX, defect: Ruler };
export const NEWS_ICONS: Record<NewsKind, Icon> = { crane_lift: Construction, road_closure: Ban, concrete_pour: Cylinder, weather: CloudRainWind, toolbox_talk: HardHat, delivery: Truck, general: Megaphone };
