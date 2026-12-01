"""Preserve view selections when Streamlit removes inactive page widgets."""

import streamlit as st


def remembered_selectbox(label, options, *, key, default=None, format_func=str):
    saved_key = f"remembered_{key}"
    selected = st.session_state.get(saved_key, default)
    if selected not in options:
        selected = default if default in options else None
    if key in st.session_state and st.session_state[key] not in options:
        st.session_state[key] = selected

    def remember():
        st.session_state[saved_key] = st.session_state[key]

    return st.selectbox(
        label, options, index=options.index(selected) if selected is not None else None,
        format_func=format_func, key=key, on_change=remember,
    )
