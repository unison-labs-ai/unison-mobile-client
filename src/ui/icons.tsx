import {
	ArrowUp,
	Bell,
	CalendarDays,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Clock,
	FileClock,
	Files,
	FileText,
	GitPullRequest,
	Globe,
	History,
	House,
	Keyboard,
	ListTodo,
	type LucideIcon,
	Mail,
	MailPlus,
	Menu,
	MessageCircle,
	MessageSquare,
	Mic,
	Paperclip,
	Pencil,
	Plug,
	Plus,
	RefreshCw,
	Search,
	Send,
	Settings,
	Shield,
	ShieldCheck,
	Sparkles,
	SquareTerminal,
	Table,
	Tag,
	Users,
	Wrench,
	X,
	Zap,
} from "lucide-react-native";

import { colors } from "./theme";

// Semantic icon names → Lucide glyphs. Components reference the semantic name so
// the icon set stays consistent and swappable from this one place.
export type IconName =
	| "attach"
	| "bell"
	| "calendar"
	| "chat"
	| "check"
	| "chevron-down"
	| "chevron-left"
	| "chevron-right"
	| "clock"
	| "close"
	| "file-clock"
	| "files"
	| "git-pull-request"
	| "globe"
	| "history"
	| "house"
	| "keyboard"
	| "list-todo"
	| "mail"
	| "mail-plus"
	| "menu"
	| "message-square"
	| "mic"
	| "note"
	| "paper-plane"
	| "pencil"
	| "plug"
	| "plus"
	| "people"
	| "refresh"
	| "search"
	| "send"
	| "settings"
	| "shield"
	| "shield-check"
	| "sparkle"
	| "table"
	| "tag"
	| "terminal"
	| "wrench"
	| "zap";

const glyphs: Record<IconName, LucideIcon> = {
	attach: Paperclip,
	bell: Bell,
	calendar: CalendarDays,
	chat: MessageCircle,
	check: Check,
	"chevron-down": ChevronDown,
	"chevron-left": ChevronLeft,
	"chevron-right": ChevronRight,
	clock: Clock,
	close: X,
	"file-clock": FileClock,
	files: Files,
	"git-pull-request": GitPullRequest,
	globe: Globe,
	history: History,
	house: House,
	keyboard: Keyboard,
	"list-todo": ListTodo,
	mail: Mail,
	"mail-plus": MailPlus,
	menu: Menu,
	"message-square": MessageSquare,
	mic: Mic,
	note: FileText,
	"paper-plane": Send,
	pencil: Pencil,
	plug: Plug,
	plus: Plus,
	people: Users,
	refresh: RefreshCw,
	search: Search,
	send: ArrowUp,
	settings: Settings,
	shield: Shield,
	"shield-check": ShieldCheck,
	sparkle: Sparkles,
	table: Table,
	tag: Tag,
	terminal: SquareTerminal,
	wrench: Wrench,
	zap: Zap,
};

export function Icon({
	color = colors.ink,
	name,
	size = 22,
	strokeWidth = 2,
}: {
	color?: string;
	name: IconName;
	size?: number;
	strokeWidth?: number;
}) {
	const Glyph = glyphs[name];

	return <Glyph color={color} size={size} strokeWidth={strokeWidth} />;
}
