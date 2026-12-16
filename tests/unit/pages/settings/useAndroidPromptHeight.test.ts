import {act, renderHook} from '@testing-library/react-native';

import type {KeyboardScrollable} from '@hooks/useKeyboardDrivenScroll/types';

import useAndroidPromptHeight from '@pages/settings/Agents/useAndroidPromptHeight';

import type {ComponentRef} from 'react';
import type {LayoutChangeEvent, View} from 'react-native';

import {Platform} from 'react-native';

import createMock from '../../../utils/createMock';

const initialOS = Platform.OS;
const normalLimit = 260;
let mockKeyboardShown = true;

jest.mock('@hooks/useKeyboardState', () => () => ({isKeyboardShown: mockKeyboardShown, keyboardHeight: mockKeyboardShown ? 300 : 0}));
jest.mock('@hooks/useWindowDimensions', () => () => ({windowWidth: 400, windowHeight: 800}));

function setup(scope: 'form' | 'profile') {
    const before = scope === 'profile' ? 650 : 200;
    const after = 110;
    let height = 60;
    const viewport = {height: 430};
    const scrollTo = jest.fn();
    const scroll = createMock<KeyboardScrollable>({
        getNativeScrollRef: () => createMock<NonNullable<ReturnType<KeyboardScrollable['getNativeScrollRef']>>>({measure: (callback) => callback(0, 0, 400, viewport.height, 0, 0)}),
        getInnerViewRef: () => createMock<NonNullable<ReturnType<KeyboardScrollable['getInnerViewRef']>>>({measure: (callback) => callback(0, 0, 400, before + height + after, 0, 0)}),
        scrollTo,
    });
    const ref = {current: scroll};
    const {result, rerender} = renderHook(() => useAndroidPromptHeight(ref, normalLimit, scope));
    result.current.promptRef.current = createMock<ComponentRef<typeof View>>({measure: (callback) => callback(0, 0, 400, height, 0, before)});

    function measure() {
        act(() => {
            jest.runOnlyPendingTimers();
        });
    }

    function resize(nextHeight: number) {
        height = nextHeight;
        const event = createMock<LayoutChangeEvent>({nativeEvent: {layout: {height}}});
        act(() => result.current.onLayout(event));
        measure();
    }

    act(() => result.current.onFocus());
    measure();
    return {result, rerender, resize, measure, scrollTo, viewport};
}

describe('useAndroidPromptHeight', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        Platform.OS = 'android';
        mockKeyboardShown = true;
    });

    afterEach(() => {
        Platform.OS = initialOS;
        jest.useRealTimers();
    });

    it('limits growth after focus without scrolling a form that can fit', () => {
        // Given a single line leaves room for the action
        const {result, resize, scrollTo} = setup('form');
        expect(result.current.maxHeight).toBe(normalLimit);

        // When the prompt grows while the keyboard stays open
        resize(180);

        // Then the editor gets the remaining space between the header and the action
        expect(result.current.maxHeight).toBe(120);
        expect(scrollTo).not.toHaveBeenCalled();
    });

    it('measures the available space again on reopening without another focus event', () => {
        // Given Android Back hides the keyboard while the long prompt retains focus
        const {result, resize, rerender, measure, viewport} = setup('form');
        resize(180);
        mockKeyboardShown = false;
        rerender({});
        expect(result.current.maxHeight).toBe(normalLimit);

        // When the keyboard reopens on the same field with more room in the form
        viewport.height = 470;
        mockKeyboardShown = true;
        rerender({});
        measure();

        // Then the old cap is replaced even though the keyboard dimensions are unchanged
        expect(result.current.maxHeight).toBe(160);
    });

    it('scrolls past unrelated profile sections instead of shrinking the editor to the minimum', () => {
        // Given the profile has content above the prompt
        const {result, resize, scrollTo} = setup('profile');

        // When a longer prompt and the action still fit together
        resize(200);

        // Then only the excess content above the prompt needs to scroll away
        expect(result.current.maxHeight).toBe(normalLimit);
        expect(scrollTo).toHaveBeenLastCalledWith({y: 530, animated: true});
    });

    it('leaves iOS keyboard handling unchanged', () => {
        // Given iOS already scrolls with the keyboard
        Platform.OS = 'ios';
        const {result, resize, scrollTo} = setup('form');

        // When the prompt grows beyond the visible area
        resize(200);

        // Then the Android height cap and scroll adjustment stay inactive
        expect(result.current.maxHeight).toBe(normalLimit);
        expect(scrollTo).not.toHaveBeenCalled();
    });
});
