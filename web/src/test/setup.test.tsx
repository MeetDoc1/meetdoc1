import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

function TestComponent() {
  return <div>MeetDoc Testing</div>;
}

describe('MeetDoc Setup Test', () => {
  it('renders the component and displays "MeetDoc Testing"', () => {
    render(<TestComponent />);
    expect(screen.getByText('MeetDoc Testing')).toBeInTheDocument();
  });
});
