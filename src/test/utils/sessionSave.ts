import {createMockResponse} from './getRouteHandler';

type SaveCallback = (error?: Error) => void;

export const succeedSessionSave = (): jest.Mock => jest.fn((callback: SaveCallback) => callback());

export const failSessionSave = (): jest.Mock => jest.fn((callback: SaveCallback) => callback(new Error('redis write failed')));

export const trackSessionSave = (res: ReturnType<typeof createMockResponse>): {save: jest.Mock; events: string[]} => {
  const events: string[] = [];
  res.redirect.mockImplementation(() => events.push('redirected'));
  const save = jest.fn((callback: SaveCallback) => setImmediate(() => {
    events.push('saved');
    callback();
  }));
  return {save, events};
};
