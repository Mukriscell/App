import type {KeyboardScrollable} from '@hooks/useKeyboardDrivenScroll/types';
import useKeyboardState from '@hooks/useKeyboardState';
import useWindowDimensions from '@hooks/useWindowDimensions';

import type {ComponentRef, RefObject} from 'react';
import type {LayoutChangeEvent, View} from 'react-native';

import {useLayoutEffect, useRef, useState} from 'react';
import {Platform} from 'react-native';

import {PROMPT_MAX_HEIGHT_ON_KEYBOARD_OPEN_LANDSCAPE_MODE as MIN_PROMPT_HEIGHT} from './const';

// On the two forms, try to keep the whole form visible. Profile has unrelated
// sections above the prompt, so only the prompt and its trailing actions must fit.
function useAndroidPromptHeight(scrollRef: RefObject<KeyboardScrollable | null>, normalLimit: number, scope: 'form' | 'profile') {
    const {isKeyboardShown, keyboardHeight} = useKeyboardState();
    const {windowHeight, windowWidth} = useWindowDimensions();
    const promptRef = useRef<ComponentRef<typeof View>>(null);
    const [isFocused, setIsFocused] = useState(false);
    const [layout, setLayout] = useState<LayoutChangeEvent['nativeEvent']['layout']>();
    const [measurement, setMeasurement] = useState<{key: string; cap: number}>();
    const isActive = Platform.OS === 'android' && isKeyboardShown && isFocused;

    const key = `${windowWidth}/${windowHeight}/${keyboardHeight}/${normalLimit}`;
    const limit = measurement?.key === key ? measurement.cap : normalLimit;

    useLayoutEffect(() => {
        if (!isActive) {
            return;
        }
        const scroll = scrollRef.current;
        const viewport = scroll?.getNativeScrollRef?.();
        const content = scroll?.getInnerViewRef?.();
        const prompt = promptRef.current;
        if (!scroll || !viewport || !content || !prompt) {
            return;
        }

        let cancelled = false;
        // Read after the keyboard resize. The viewport already excludes the
        // keyboard, so subtracting keyboardHeight again would count it twice.
        const frame = requestAnimationFrame(() => {
            viewport.measure((_x, _y, _width, visibleHeight, _pageX, viewportTop) => {
                content.measure((_cx, _cy, _cw, contentHeight, _cpx, contentTop) => {
                    prompt.measure((_px, _py, _pw, promptHeight, _ppx, promptTop) => {
                        if (cancelled || visibleHeight <= 0 || contentHeight <= 0 || promptHeight <= 0) {
                            return;
                        }
                        const overflow = contentHeight - visibleHeight;
                        // Ignore rounding differences in both measurements so resizing and scrolling can settle.
                        if (overflow <= 1) {
                            return;
                        }

                        const beforePrompt = Math.max(0, promptTop - contentTop);
                        const excludedHeight = scope === 'profile' ? beforePrompt : 0;
                        const available = Math.floor(promptHeight + excludedHeight - overflow);
                        const cap = Math.min(normalLimit, Math.max(MIN_PROMPT_HEIGHT, available));
                        setMeasurement((previous) => (previous?.key === key && previous.cap === cap ? previous : {key, cap}));

                        // Only scroll the part that shrinking the input cannot absorb.
                        // Stop at the top of the prompt so the editor remains usable.
                        const shrink = Math.max(0, promptHeight - cap);
                        const target = Math.max(0, Math.min(overflow - shrink, beforePrompt));
                        // Keep the current offset when Android has already scrolled far enough for the caret.
                        if (target > viewportTop - contentTop + 1) {
                            scroll.scrollTo({y: target, animated: true});
                        }
                    });
                });
            });
        });
        return () => {
            cancelled = true;
            cancelAnimationFrame(frame);
        };
    }, [isActive, key, layout, normalLimit, scope, scrollRef]);

    return {
        promptRef,
        maxHeight: isActive ? limit : normalLimit,
        onFocus: () => {
            if (Platform.OS !== 'android') {
                return;
            }
            setIsFocused(true);
        },
        onBlur: () => {
            if (Platform.OS !== 'android') {
                return;
            }
            setIsFocused(false);
            setMeasurement(undefined);
        },
        onLayout: (event: LayoutChangeEvent) => {
            if (!isActive) {
                return;
            }
            setLayout(event.nativeEvent.layout);
        },
    };
}

export default useAndroidPromptHeight;
