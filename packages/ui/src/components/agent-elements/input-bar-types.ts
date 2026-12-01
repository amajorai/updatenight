import type { ChatStatus } from "ai";
import type React from "react";
import type { SuggestionItem } from "./input/suggestions";
import type {
	QuestionAnswer,
	QuestionConfig,
} from "./question/question-prompt";

export interface InputConfig {
	attachmentButtonPosition: "left" | "right";
	attachmentPreviewStyle: "thumbnail" | "chip" | "hidden";
	inputBarPlaceholder: string;
}

export interface AttachedImage {
	filename: string;
	id: string;
	size?: number;
	url: string;
}

export interface AttachedFile {
	filename: string;
	id: string;
	size?: number;
}

export interface InputBarProps {
	attachedFiles?: AttachedFile[];
	attachedImages?: AttachedImage[];
	autoFocus?: boolean;
	className?: string;
	disabled?: boolean;
	/**
	 * When true (default) clicking a staged image attachment opens a
	 * fullscreen lightbox preview. Set to false for plain thumbnails.
	 */
	enableImagePreview?: boolean;
	infoBar?: {
		title?: string;
		description?: string;
		onClose?: () => void;
		position?: "top" | "bottom";
		/** Optional primary action rendered on the right (for example "Upgrade"). */
		action?: {
			label: string;
			onClick: () => void;
		};
	};
	isDragOver?: boolean;
	/** Content rendered on the left of the toolbar, next to the attachment button. */
	leftActions?: React.ReactNode;
	onAttach?: () => void;
	onChange?: (value: string) => void;
	onPaste?: (e: React.ClipboardEvent) => void;
	onRemoveFile?: (id: string) => void;
	onRemoveImage?: (id: string) => void;
	onSend: (message: { role: "user"; content: string }) => void;
	onStop: () => void;
	placeholder?: string;
	questionBar?: {
		id: string;
		questions: QuestionConfig[];
		questionIndex?: number;
		totalQuestions?: number;
		onPreviousQuestion?: () => void;
		onNextQuestion?: () => void;
		submitLabel?: string;
		skipLabel?: string;
		allowSkip?: boolean;
		onSubmit: (answer: QuestionAnswer) => void;
		onSkip?: () => void;
	};
	/** Content rendered on the right of the toolbar, before the send button. */
	rightActions?: React.ReactNode;
	status: ChatStatus;
	suggestions?:
		| SuggestionItem[]
		| {
				items: SuggestionItem[];
				className?: string;
				itemClassName?: string;
		  };
	typingAnimation?: {
		text: string;
		duration: number;
		image?: string;
		isActive: boolean;
		onComplete: () => void;
	};
	value?: string;
}
