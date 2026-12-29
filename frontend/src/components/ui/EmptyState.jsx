export default function EmptyState({ icon: IconCmp, title, description, action }) {
  return (
    <div className="empty-state">
      {IconCmp && (
        <div className="empty-icon">
          <IconCmp size={24} />
        </div>
      )}
      <h3 className="empty-title">{title}</h3>
      {description && <p className="empty-desc">{description}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}
