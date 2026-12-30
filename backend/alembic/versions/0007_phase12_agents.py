"""Phase 12 schema: agent_workflow_runs and agent_step_logs tables.

Revision ID: 0007_phase12_agents
Revises: 0006_phase08_trends
Create Date: 2026-12-30
"""

import sqlalchemy as sa
from alembic import op

revision = "0007_phase12_agents"
down_revision = "0006_phase08_trends"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "agent_workflow_runs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("workflow_code", sa.String(length=48), nullable=False, unique=True),
        sa.Column(
            "dataset_batch_id",
            sa.String(length=36),
            sa.ForeignKey("dataset_batches.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("provider_mode", sa.String(length=24), nullable=False),
        sa.Column("objective", sa.String(length=240), nullable=False),
        sa.Column("approval_status", sa.String(length=32), nullable=False),
        sa.Column("summary_markdown", sa.Text(), nullable=False),
        sa.Column("citations_json", sa.JSON(), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column(
            "created_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "reviewed_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("review_rationale", sa.Text(), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "approval_status IN ('AWAITING_HUMAN_APPROVAL', 'APPROVED_ADVISORY', 'REJECTED')",
            name="ck_agent_runs_approval",
        ),
        sa.CheckConstraint(
            "provider_mode IN ('deterministic_local', 'external_optional')",
            name="ck_agent_runs_provider",
        ),
    )
    op.create_index("ix_agent_runs_workflow_code", "agent_workflow_runs", ["workflow_code"])
    op.create_index(
        "ix_agent_runs_batch_status",
        "agent_workflow_runs",
        ["dataset_batch_id", "approval_status"],
    )

    op.create_table(
        "agent_step_logs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "workflow_run_id",
            sa.String(length=36),
            sa.ForeignKey("agent_workflow_runs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("step_order", sa.Integer(), nullable=False),
        sa.Column("agent_name", sa.String(length=64), nullable=False),
        sa.Column("tool_scope", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("output_summary", sa.Text(), nullable=False),
        sa.Column("output_json", sa.JSON(), nullable=False),
        sa.Column("executed_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('COMPLETED', 'WARNING', 'SKIPPED', 'ERROR')",
            name="ck_agent_steps_status",
        ),
    )
    op.create_index(
        "ix_agent_steps_workflow_order",
        "agent_step_logs",
        ["workflow_run_id", "step_order"],
    )


def downgrade() -> None:
    op.drop_index("ix_agent_steps_workflow_order", table_name="agent_step_logs")
    op.drop_table("agent_step_logs")
    op.drop_index("ix_agent_runs_batch_status", table_name="agent_workflow_runs")
    op.drop_index("ix_agent_runs_workflow_code", table_name="agent_workflow_runs")
    op.drop_table("agent_workflow_runs")
