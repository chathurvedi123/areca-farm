import { render, screen } from '@testing-library/react';
import App from './App';

test('renders the Areca Farm home screen', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: /Areca Farm Management/i })).toBeInTheDocument();
  expect(screen.getByText('Owner Login')).toBeInTheDocument();
});
