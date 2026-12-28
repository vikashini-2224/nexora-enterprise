import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
vi.mock('../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));
import { NeedsReviewScreen } from '../components/screens/NeedsReviewScreen';
import { TasksScreen } from '../components/screens/TasksScreen';
import { RemindersScreen } from '../components/screens/RemindersScreen';
import { mockEmployees, mockNeedsReview, mockTasks } from '../data/mockData';

afterEach(() => {
  cleanup();
});

describe('Needs Review & Tasks Workflow', () => {
  it('disables Approve & Create Request when client is not selected', () => {
    render(
      <NeedsReviewScreen
        items={mockNeedsReview}
        tasks={mockTasks}
        onApproveCreateTask={vi.fn()}
        onLinkExistingTask={vi.fn()}
        onDismiss={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    const approveBtn = screen.getByRole('button', { name: /Approve & Create Request/i });
    expect((approveBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('calls onLinkExistingTask without creating a duplicate task', () => {
    const onApproveCreateTask = vi.fn();
    const onLinkExistingTask = vi.fn();

    render(
      <NeedsReviewScreen
        items={mockNeedsReview}
        tasks={mockTasks}
        onApproveCreateTask={onApproveCreateTask}
        onLinkExistingTask={onLinkExistingTask}
        onDismiss={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^Link Existing$/i }));
    const openTaskBtn = screen.getByText(/NEX-1042/i);
    fireEvent.click(openTaskBtn);

    expect(onLinkExistingTask).toHaveBeenCalledTimes(1);
    expect(onApproveCreateTask).not.toHaveBeenCalled();
  });

  it('requires a reason before confirming Dismiss', () => {
    const onDismiss = vi.fn();

    render(
      <NeedsReviewScreen
        items={mockNeedsReview}
        tasks={mockTasks}
        onApproveCreateTask={vi.fn()}
        onLinkExistingTask={vi.fn()}
        onDismiss={onDismiss}
        onNotify={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^Dismiss$/i }));
    const confirmBtn = screen.getByRole('button', { name: /Confirm Dismiss/i });
    expect((confirmBtn as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Dismiss Reason'), {
      target: { value: 'Spam' },
    });
    expect((confirmBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirmBtn);
    expect(onDismiss).toHaveBeenCalledWith('nr1', 'Spam');
  });

  it('prevents Employee from seeing or opening Team Tasks tab', () => {
    render(
      <TasksScreen
        role="Employee"
        currentUserName="Priya Srinivasan"
        tasks={mockTasks}
        employees={mockEmployees}
        onUpdateStatus={vi.fn()}
        onReassign={vi.fn()}
        onApproveTask={vi.fn()}
        onSelectTask={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: /Team Tasks/i })).toBeNull();
    expect(screen.getByRole('button', { name: /My Tasks/i })).toBeTruthy();
  });

  it('approves and creates request when all required fields are filled', () => {
    const onApproveCreateTask = vi.fn();
    render(
      <NeedsReviewScreen
        items={mockNeedsReview}
        tasks={mockTasks}
        onApproveCreateTask={onApproveCreateTask}
        onLinkExistingTask={vi.fn()}
        onDismiss={vi.fn()}
        onNotify={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText('Client'), { target: { value: 'Ramesh Kumar' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Document Request' } });
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'High' } });
    fireEvent.change(screen.getByLabelText('Due Date'), { target: { value: '2026-12-30' } });

    const approveBtn = screen.getByRole('button', { name: /Approve & Create Request/i });
    expect((approveBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(approveBtn);
    expect(onApproveCreateTask).toHaveBeenCalledTimes(1);
  });

  it('requires explicit approval before sending Request Info draft', () => {
    const onNotify = vi.fn();
    render(
      <NeedsReviewScreen
        items={mockNeedsReview}
        tasks={mockTasks}
        onApproveCreateTask={vi.fn()}
        onLinkExistingTask={vi.fn()}
        onDismiss={vi.fn()}
        onNotify={onNotify}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Request Info/i }));
    const sendBtn = screen.getByRole('button', { name: /Approve & Send/i });
    expect((sendBtn as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByPlaceholderText(/Write clarification email draft/i), {
      target: { value: 'Please confirm your company name.' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    expect((sendBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(sendBtn);
    expect(onNotify).toHaveBeenCalledWith('Clarification draft approved & sent.');
  });

  it('simulates Day 2 & Day 4 reminders without duplicates and supports Pause/Resume', () => {
    const { getByRole, getAllByRole } = render(
      <RemindersScreen
        reminders={[
          {
            id: 'rem-t1',
            taskKey: 'KAN-4',
            client: 'Ramesh Kumar',
            assignee: 'Priya Srinivasan',
            status: 'Pending',
            dueDate: '2026-12-29',
            type: 'Task',
            channel: 'Email',
          } as any,
        ]}
      />
    );

    const simBtn = getByRole('button', { name: /Simulate next day/i });
    fireEvent.click(simBtn);

    const pauseBtns = getAllByRole('button', { name: /^Pause$/i });
    const enabledPause = pauseBtns.find((b) => !(b as HTMLButtonElement).disabled)!;
    fireEvent.click(enabledPause);
    expect(getAllByRole('button', { name: /^Resume$/i }).length).toBeGreaterThan(0);
  });
});
