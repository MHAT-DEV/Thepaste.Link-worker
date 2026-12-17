import { Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, Input } from '../ui/Field';

interface AuthFieldProps {
	id: string;
	label: string;
	type?: 'text' | 'email' | 'password';
	value: string;
	onChange: (value: string) => void;
	autoComplete: string;
	hint?: string;
	error?: string;
	disabled?: boolean;
	maxLength?: number;
}

export function AuthField({
	id,
	label,
	type = 'text',
	value,
	onChange,
	autoComplete,
	hint,
	error,
	disabled = false,
	maxLength,
}: AuthFieldProps) {
	const { t } = useTranslation();
	const [visible, setVisible] = useState(false);
	const generatedId = useId();
	const fieldId = id || generatedId;
	const isPassword = type === 'password';
	const inputType = isPassword && visible ? 'text' : type;

	return (
		<Field label={label} htmlFor={fieldId} hint={hint} error={error}>
			<div className="relative">
				<Input
					id={fieldId}
					name={fieldId}
					type={inputType}
					value={value}
					onChange={(event) => onChange((event.target as unknown as { value: string }).value)}
					autoComplete={autoComplete}
					disabled={disabled}
					maxLength={maxLength}
					required
					aria-invalid={error ? true : undefined}
					aria-describedby={
						[ hint ? `${fieldId}-hint` : null, error ? `${fieldId}-error` : null]
							.filter(Boolean)
							.join(' ') || undefined
					}
					className={isPassword ? 'pr-12' : undefined}
				/>
				{isPassword ? (
					<button
						type="button"
						onClick={() => setVisible((current) => !current)}
						aria-label={t(visible ? 'auth.fields.hidePassword' : 'auth.fields.showPassword')}
						aria-pressed={visible}
						aria-controls={fieldId}
						disabled={disabled}
						className="absolute right-1.5 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
					>
						{visible ? (
							<EyeOff className="size-5" aria-hidden="true" />
						) : (
							<Eye className="size-5" aria-hidden="true" />
						)}
					</button>
				) : null}
			</div>
		</Field>
	);
}
