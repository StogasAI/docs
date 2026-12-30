/** Text with the names and values between its backticks as code. */
export function InlineCode({ children }: { children: string }) {
	return children
		.split('`')
		.map((part, index) => (index % 2 ? <code key={index}>{part}</code> : part));
}
