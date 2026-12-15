import type {Locator, Page} from '@playwright/test';

import {BaseModel} from './BaseModel';

export class DataIssuesToast extends BaseModel {
    readonly details: Locator;
    readonly codes: Locator;
    readonly copy: Locator;
    readonly close: Locator;

    constructor(page: Page) {
        super(
            page,
            page.locator('[data-toast]').filter({has: page.getByTestId('data-issues-toast')}),
        );
        this.details = this.selector.getByRole('button', {name: 'Technical details'});
        this.codes = this.selector.getByTestId('data-issues-codes');
        this.copy = this.selector.getByRole('button', {name: 'Copy'});
        this.close = this.selector.getByRole('button', {name: 'Close'});
    }
}
