import chalk from 'chalk';

export class ResyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ResyError';
    // Maintain proper prototype chain in compiled JS
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class AuthError extends ResyError {
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class NotFoundError extends ResyError {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class BookingError extends ResyError {
  constructor(message: string) {
    super(message);
    this.name = 'BookingError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class NetworkError extends ResyError {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function handleError(e: unknown, debug: boolean): never {
  if (debug) {
    if (e instanceof Error) {
      console.error(chalk.red(`[${e.name}] ${e.message}`));
      if (e.stack) {
        console.error(chalk.dim(e.stack));
      }
    } else {
      console.error(chalk.red('An unknown error occurred:'), e);
    }
  } else {
    if (e instanceof Error) {
      console.error(chalk.red(`Error: ${e.message}`));
    } else {
      console.error(chalk.red('An unexpected error occurred. Run with --debug for details.'));
    }
  }
  process.exit(1);
}
