"""Preserve view selections when Streamlit removes inactive page widgets."""

from collections import Counter

import streamlit as st


def distinct_labels(labels):
    counts = Counter(labels.values())
    return {key: label if counts[label] == 1 else f"{label} ({key})" for key, label in labels.items()}


def remembered_text_input(label, *, key):
    saved_key = f"remembered_{key}"

    def remember():
        st.session_state[saved_key] = st.session_state[key]

    return st.text_input(label, value=st.session_state.get(saved_key, ""), key=key, on_change=remember)


def remembered_selectbox(label, options, *, key, default=None, format_func=str, saved_key=None):
    saved_key = saved_key or f"remembered_{key}"
    selected = st.session_state.get(saved_key, default)
    if selected is not None and selected not in options:
        st.session_state.pop(saved_key, None)
        selected = default if default in options else None
    if key in st.session_state and st.session_state[key] != selected:
        st.session_state[key] = selected

    def remember():
        st.session_state[saved_key] = st.session_state[key]

    return st.selectbox(
        label, options, index=options.index(selected) if selected is not None else None,
        format_func=format_func, key=key, on_change=remember,
    )
